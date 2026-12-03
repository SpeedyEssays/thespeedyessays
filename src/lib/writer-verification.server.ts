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
