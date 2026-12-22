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
  document: { name: string; path: string; contentType: string } | null;
};

type SubmissionResult =
  | "submitted"
  | "deadline-passed"
  | "note-required"
  | "document-required"
  | "upload-incomplete"
  | "save-failed"
  | "unavailable";

export async function saveWriterVerification({
  id,
  writerId,
  note,
  document,
}: VerificationSubmission) {
  let outcome: SubmissionResult | undefined;
  try {
    const {
      rows: [result],
    } = await getDb().execute<{ outcome: SubmissionResult }>(sql`
      select writerswave_private.record_verification_submission(
        ${id}::uuid, ${writerId}::text, ${note}::text,
        ${document?.name ?? null}::text, ${document?.path ?? null}::text,
        ${document?.contentType ?? null}::text
      ) as outcome
    `);
    outcome = result?.outcome;
  } catch (error) {
    // Driver messages can include the writer's private note and filenames.
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    const code =
      cause && typeof cause === "object" && "code" in cause ? cause.code : null;
    console.warn(
      "A writer verification submission could not be saved.",
      typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? code : undefined,
    );
    outcome = "save-failed";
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
    case "upload-incomplete":
      throw new Error(
        "The upload could not be verified. Select the file again and retry.",
      );
    case "save-failed":
      throw new Error(
        "Support hasn’t received your submission yet. Please try again.",
      );
    default:
      throw new Error("This verification request is unavailable.");
  }
}
