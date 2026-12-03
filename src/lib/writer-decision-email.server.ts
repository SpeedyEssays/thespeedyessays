import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../../db";
import { writerAssessments } from "../../db/schema";
import { gmailSenderConfig, sendGmail } from "./gmail-sender.server";
import {
  writerApprovalMessage,
  writerDeclineMessage,
} from "./writer-account-email.server";
import {
  decisionEmailRetryWindowMs,
  type WriterApplicationDecision,
} from "./writer-decision-email";
import { writerSiteOrigin } from "./writer-origin.server";

type GmailResult = Awaited<ReturnType<typeof sendGmail>>;

const leaseMs = 2 * 60_000;
const batchSize = 3;
const rejectedBeforeSend = new Set<GmailResult>([
  "access-denied",
  "deployment-access",
  "deployment-missing",
  "invalid",
  "quota",
  "busy",
]);

const eligibleDecision = sql`
  s.essay_submitted_at is not null
  and s.decision_email_sent_at is null
  and s.approval_email_queued_at is null
  and (
    (w.status = 'active' and s.declined_at is null)
    or (w.status = 'pending' and s.declined_at is not null)
  )
  and u.email_confirmed_at is not null
  and u.deleted_at is null
  and (u.banned_until is null or u.banned_until <= now())
  and u.raw_app_meta_data->'roles' ? 'writer'
  and not (u.raw_app_meta_data->'roles' ? 'admin')
`;

export async function deliverWriterDecisionEmails(writerId?: string) {
  const db = getDb();
  const config = gmailSenderConfig("writerswave");
  if (!config) {
    await db.execute(sql`
      update public.writer_assessments s
      set decision_email_failure = 'not-configured'
      from public.writer_profiles w join auth.users u on u.id::text = w.user_id
      where s.writer_id = w.user_id and ${eligibleDecision}
        and s.decision_email_failure is distinct from 'not-configured'
        and (s.decision_email_lease_id is null or s.decision_email_next_attempt_at <= now())
        and (${writerId ?? null}::text is null or s.writer_id = ${writerId ?? null})
    `);
    return "not-configured" as const;
  }

  const lease = crypto.randomUUID();
  const now = new Date();
  const retryCutoff = new Date(now.getTime() - decisionEmailRetryWindowMs);
  const { rows } = await db.execute<{
    id: string;
    name: string;
    email: string;
    decision: WriterApplicationDecision;
    uncertainSince: Date | null;
  }>(sql`
    with ready as (
      select s.writer_id, w.name, u.email,
        case when s.declined_at is null then 'approved' else 'declined' end as decision,
        s.decision_email_uncertain_since as uncertain_since
      from public.writer_assessments s
      join public.writer_profiles w on w.user_id = s.writer_id
      join auth.users u on u.id::text = s.writer_id
      where ${eligibleDecision}
        and (
          s.decision_email_next_attempt_at <= now()
          or (${writerId ?? null}::text is not null and s.decision_email_lease_id is null)
        )
        and (s.decision_email_uncertain_since is null or s.decision_email_uncertain_since > ${retryCutoff.toISOString()}::timestamptz)
        and (${writerId ?? null}::text is null or s.writer_id = ${writerId ?? null})
      order by s.decision_email_next_attempt_at, s.essay_submitted_at, s.writer_id
      limit ${writerId ? 1 : batchSize}
      for update of s skip locked
    )
    update public.writer_assessments s
    set decision_email_lease_id = ${lease}::uuid,
      decision_email_next_attempt_at = ${new Date(now.getTime() + leaseMs).toISOString()}::timestamptz,
      decision_email_uncertain_since = coalesce(s.decision_email_uncertain_since, now())
    from ready r
    where s.writer_id = r.writer_id
    returning s.writer_id as id, r.name, r.email, r.decision, r.uncertain_since as "uncertainSince"
  `);

  const origin = writerSiteOrigin() ?? "https://app.writerswave.workers.dev";
  let lastResult: "sent" | GmailResult | "waiting" = "waiting";
  for (const writer of rows) {
    const message =
      writer.decision === "approved"
        ? writerApprovalMessage(writer, origin)
        : writerDeclineMessage(writer);
    const result = await sendGmail(config, message);
    const sentAt = result === "queued" ? new Date() : null;
    const retryAfter = result === "quota" ? 60 * 60_000 : 5 * 60_000;
    const [recorded] = await db
      .update(writerAssessments)
      .set({
        decisionEmailSentAt: sentAt,
        decisionEmailFailure: sentAt ? null : result,
        decisionEmailLeaseId: null,
        decisionEmailNextAttemptAt: new Date(Date.now() + retryAfter),
        // A lost response may follow a successful send. Keep using the same
        // message ID inside Apps Script's one-day deduplication window.
        decisionEmailUncertainSince: sentAt
          ? null
          : (writer.uncertainSince ??
            (rejectedBeforeSend.has(result) ? null : now)),
      })
      .where(
        and(
          eq(writerAssessments.writerId, writer.id),
          eq(writerAssessments.decisionEmailLeaseId, lease),
        ),
      )
      .returning({ writerId: writerAssessments.writerId });
    if (recorded) lastResult = sentAt ? "sent" : result;
  }
  return lastResult;
}
