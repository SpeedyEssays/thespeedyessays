import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db";
import { writerProfiles } from "../../db/schema";
import type { WriterStatus } from "./writers";

export async function writerStatusForSession(
  writerId: string,
): Promise<WriterStatus> {
  const db = getDb();
  const [profile] = await db
    .select({
      status: writerProfiles.status,
      verificationExpired: sql<boolean>`exists (
        select 1 from public.writer_verifications v
        where v.writer_id = ${writerProfiles.userId} and v.status = 'requested'
          and v.due_at <= statement_timestamp()
      )`,
    })
    .from(writerProfiles)
    .where(eq(writerProfiles.userId, writerId));
  if (profile?.status !== "restricted" || !profile.verificationExpired)
    return profile?.status ?? "pending";

  await db.execute(
    sql`select writerswave_private.expire_writer_verifications(${writerId})`,
  );
  const [updated] = await db
    .select({ status: writerProfiles.status })
    .from(writerProfiles)
    .where(eq(writerProfiles.userId, writerId));
  return updated?.status ?? "pending";
}

type VerificationSubmission = {
  id: string;
  writerId: string;
  note: string;
  document: { name: string; base64: string } | null;
};

type SubmissionResult =
  | "submitted"
  | "deadline-passed"
  | "note-required"
  | "document-required"
  | "unavailable";

export async function saveWriterVerification({
  id,
  writerId,
  note,
  document,
}: VerificationSubmission) {
  let outcome: SubmissionResult | undefined;
  try {
    // Use one implicit transaction so the response and its status commit together.
    // A text parameter keeps raw document bytes out of the Worker’s PG driver.
    const {
      rows: [result],
    } = await getDb().execute<{ outcome: SubmissionResult }>(sql`
      with writer as materialized (
        select user_id
        from public.writer_profiles
        where user_id = ${writerId} and status = 'restricted'
        for update
      ),
      request as materialized (
        select v.id, v.status, v.due_at, v.evidence_kind
        from public.writer_verifications v
        join writer w on w.user_id = v.writer_id
        where v.id = ${id}::uuid
        for update of v
      ),
      submitted as (
        update public.writer_verifications v
        set status = 'submitted', submitted_at = statement_timestamp()
        from request r
        where v.id = r.id and v.status = 'requested'
          and r.due_at > statement_timestamp()
          and case when r.evidence_kind = 'written'
            then ${note !== ""}::boolean
            else ${document !== null}::boolean
          end
        returning v.id, v.evidence_kind
      ),
      saved as (
        insert into public.writer_verification_evidence
          (verification_id, note, document_name, document)
        select id, ${note},
          case when evidence_kind <> 'written' then ${document?.name ?? null}::text end,
          case when evidence_kind <> 'written'
            then decode(${document?.base64 ?? null}::text, 'base64')
          end
        from submitted
        returning verification_id
      )
      select case
        when exists (select 1 from saved) or r.status = 'submitted' then 'submitted'
        when r.status is distinct from 'requested' then 'unavailable'
        when r.due_at <= statement_timestamp() then 'deadline-passed'
        when r.evidence_kind = 'written' then 'note-required'
        else 'document-required'
      end as outcome
      from (select 1) available
      left join request r on true
    `);
    outcome = result?.outcome;
  } catch {
    // Driver errors may include bound evidence. Keep them out of responses and logs.
    console.warn("A writer verification submission could not be confirmed.");
    throw new Error(
      "We couldn’t confirm your submission. Refresh the page and try again.",
    );
  }

  switch (outcome) {
    case "submitted":
      return { submitted: true };
    case "deadline-passed":
      throw new Error("The verification deadline has passed.");
    case "note-required":
      throw new Error("Enter the written response requested by Support.");
    case "document-required":
      throw new Error("Choose the document requested by Support.");
    default:
      throw new Error("This verification request is unavailable.");
  }
}
