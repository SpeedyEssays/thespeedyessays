import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";
import { getDb } from "../../db";
import { sendGmail } from "./gmail-sender.server";
import {
  writerApprovalMessage,
  writerBlockMessage,
  writerDeclineMessage,
} from "./writer-account-email.server";
import {
  decisionEmailRetryWindowMs,
  type WriterEmailDecision,
} from "./writer-decision-email";
import {
  getWriterGmailConnection,
  writerMailOrigin,
} from "./writer-gmail.server";

type GmailResult = Awaited<ReturnType<typeof sendGmail>>;
type Connection = Awaited<ReturnType<typeof getWriterGmailConnection>>;

const leaseMs = 2 * 60_000;
const batchSize = 3;
type DecisionScheduler = (send: () => Promise<unknown>) => void;
const decisionScheduler = new AsyncLocalStorage<DecisionScheduler>();
const rejectedBeforeSend = new Set<GmailResult>([
  "access-denied",
  "deployment-access",
  "deployment-missing",
  "invalid",
  "quota",
  "busy",
]);

async function sendDecisionBatch(
  connection: Connection,
  writerId?: string,
  blocked = false,
) {
  const db = getDb();
  const { config, issue } = connection;
  const table = blocked
    ? sql`public.writer_block_notices`
    : sql`public.writer_assessments`;
  const eligible = sql`
    ${
      blocked
        ? sql`w.status = 'blocked'`
        : sql`
      coalesce(s.essay_submitted_at, s.documents_submitted_at) is not null
      and s.approval_email_queued_at is null
      and ((w.status = 'active' and s.declined_at is null)
        or (w.status = 'pending' and s.declined_at is not null))
      and (u.banned_until is null or u.banned_until <= now())
    `
    }
    and s.decision_email_sent_at is null
    and u.email_confirmed_at is not null
    and u.deleted_at is null
    and u.raw_app_meta_data->'roles' ? 'writer'
    and not (u.raw_app_meta_data->'roles' ? 'admin')
    ${writerId ? sql`and s.writer_id = ${writerId}` : sql``}
  `;
  if (!config) {
    await db.execute(sql`
      update ${table} s
      set decision_email_failure = ${issue}
      from public.writer_profiles w join auth.users u on u.id::text = w.user_id
      where s.writer_id = w.user_id and ${eligible}
        and s.decision_email_failure is distinct from ${issue}
        and (s.decision_email_lease_id is null or s.decision_email_next_attempt_at <= now())
    `);
    return issue;
  }

  const lease = crypto.randomUUID();
  const now = new Date();
  const retryCutoff = new Date(now.getTime() - decisionEmailRetryWindowMs);
  const { rows } = await db.execute<{
    writerId: string;
    noticeId: string;
    name: string;
    email: string;
    decision: WriterEmailDecision;
    reason: string | null;
    uncertainSince: Date | null;
  }>(sql`
    with ready as (
      select s.writer_id, w.name, u.email,
        ${
          blocked
            ? sql`s.id::text as notice_id, s.reason, 'blocked' as decision`
            : sql`s.writer_id as notice_id, null::text as reason,
              case when s.declined_at is null then 'approved' else 'declined' end as decision`
        },
        s.decision_email_uncertain_since as uncertain_since
      from ${table} s
      join public.writer_profiles w on w.user_id = s.writer_id
      join auth.users u on u.id::text = s.writer_id
      where ${eligible}
        and (s.decision_email_next_attempt_at <= now()
          ${writerId ? sql`or s.decision_email_lease_id is null` : sql``})
        and (s.decision_email_uncertain_since is null or s.decision_email_uncertain_since > ${retryCutoff.toISOString()}::timestamptz)
      order by s.decision_email_next_attempt_at, s.writer_id
      limit ${writerId ? 1 : batchSize}
      for update of s skip locked
    )
    update ${table} s
    set decision_email_lease_id = ${lease}::uuid,
      decision_email_next_attempt_at = ${new Date(now.getTime() + leaseMs).toISOString()}::timestamptz,
      decision_email_uncertain_since = coalesce(s.decision_email_uncertain_since, now())
    from ready r
    where s.writer_id = r.writer_id
    returning s.writer_id as "writerId", r.notice_id as "noticeId", r.name, r.email,
      r.decision, r.reason, r.uncertain_since as "uncertainSince"
  `);

  let lastResult: "sent" | GmailResult | "waiting" = "waiting";
  const origin = writerMailOrigin();
  for (const writer of rows) {
    const recipient = {
      id: writer.noticeId,
      email: writer.email,
      name: writer.name,
    };
    const message =
      writer.decision === "blocked"
        ? writerBlockMessage(recipient, writer.reason ?? "")
        : writer.decision === "approved"
          ? writerApprovalMessage(recipient, origin)
          : writerDeclineMessage(recipient);
    const result = await sendGmail(config, message);
    const sent = result === "queued";
    const retryAfter = result === "quota" ? 60 * 60_000 : 5 * 60_000;
    // A lost response can follow a successful send. Retry with the same Gmail ID.
    const uncertainSince = sent
      ? null
      : (writer.uncertainSince ??
        (rejectedBeforeSend.has(result) ? null : now));
    const {
      rows: [recorded],
    } = await db.execute(sql`
      update ${table}
      set decision_email_sent_at = ${sent ? new Date().toISOString() : null}::timestamptz,
        decision_email_failure = ${sent ? null : result},
        decision_email_lease_id = null,
        decision_email_next_attempt_at = ${new Date(Date.now() + retryAfter).toISOString()}::timestamptz,
        decision_email_uncertain_since = ${uncertainSince?.toISOString() ?? null}::timestamptz
      where writer_id = ${writer.writerId} and decision_email_lease_id = ${lease}::uuid
      returning writer_id
    `);
    if (recorded) lastResult = sent ? "sent" : result;
  }
  return lastResult;
}

export async function deliverWriterDecisionEmails(
  writerId?: string,
  blocked = false,
) {
  const connection = await getWriterGmailConnection();
  if (!writerId) await sendDecisionBatch(connection, undefined, true);
  return sendDecisionBatch(connection, writerId, blocked);
}

export function withWriterDecisionScheduler<T>(
  scheduler: DecisionScheduler | undefined,
  run: () => T,
) {
  return scheduler ? decisionScheduler.run(scheduler, run) : run();
}

export async function dispatchWriterDecisionEmail(
  writerId: string,
  blocked = false,
) {
  const send = () =>
    deliverWriterDecisionEmails(writerId, blocked).catch(
      () => "waiting" as const,
    );
  const schedule = decisionScheduler.getStore();
  if (schedule) {
    schedule(send);
    return "queued" as const;
  }
  const result = await send();
  return result === "waiting" ? ("queued" as const) : result;
}
