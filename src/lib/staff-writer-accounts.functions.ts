import { createServerFn } from "@tanstack/react-start";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { writerAssessments, writerProfiles } from "../../db/schema";
import { queueAccountEmails } from "./auth-email-delivery.server";
import { gmailSenderConfig } from "./gmail-sender.server";
import { requireAdmin } from "./identity.functions";
import { writerApprovalMessage } from "./writer-account-email.server";
import { writerAssessmentStage } from "./writer-assessment";
import { writerSiteOrigin } from "./writer-origin.server";
import type { WriterVerificationStatus } from "./writer-verification";
import { writerStatuses, type WriterStatus } from "./writers";

export const listStaffWriters = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { rows } = await getDb().execute<{
      id: string;
      name: string;
      writerNumber: number;
      email: string;
      status: WriterStatus;
      verified: boolean;
      verificationStatus: WriterVerificationStatus | null;
      quizStartedAt: Date | null;
      quizSubmittedAt: Date | null;
      essayStartedAt: Date | null;
      essaySubmittedAt: Date | null;
      declinedAt: Date | null;
      approvalEmailQueuedAt: Date | null;
    }>(sql`
      select w.user_id as id, w.name, w.writer_number as "writerNumber", a.email, w.status,
        a.email_confirmed_at is not null as verified, v.status as "verificationStatus",
        s.quiz_started_at as "quizStartedAt",
        s.quiz_submitted_at as "quizSubmittedAt", s.essay_started_at as "essayStartedAt",
        s.essay_submitted_at as "essaySubmittedAt", s.declined_at as "declinedAt",
        s.approval_email_queued_at as "approvalEmailQueuedAt"
      from public.writer_profiles w
      join auth.users a on a.id::text = w.user_id
      left join public.writer_assessments s on s.writer_id = w.user_id
      left join lateral (
        select status from public.writer_verifications
        where writer_id = w.user_id order by created_at desc limit 1
      ) v on w.status in ('restricted', 'blocked')
      where a.deleted_at is null and a.raw_app_meta_data->'roles' ? 'writer'
        and not (a.raw_app_meta_data->'roles' ? 'admin')
      order by case
        when w.status = 'pending' and s.essay_submitted_at is not null and s.declined_at is null then 0
        when w.status = 'pending' and s.declined_at is null then 1
        else 2
      end, coalesce(s.essay_submitted_at, w.created_at) desc, w.user_id
    `);
    const now = new Date();
    return rows.map(
      ({
        quizStartedAt,
        quizSubmittedAt,
        essayStartedAt,
        essaySubmittedAt,
        declinedAt,
        approvalEmailQueuedAt,
        ...profile
      }) => ({
        ...profile,
        assessment: writerAssessmentStage(
          quizStartedAt
            ? {
                quizStartedAt: new Date(quizStartedAt),
                quizSubmittedAt,
                essayStartedAt: essayStartedAt && new Date(essayStartedAt),
                essaySubmittedAt,
                declinedAt,
              }
            : null,
          now,
        ),
        submitted: essaySubmittedAt !== null,
        approvalEmailPending:
          profile.status === "active" &&
          essaySubmittedAt !== null &&
          approvalEmailQueuedAt === null,
      }),
    );
  });

export const changeWriterStatus = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z.object({
      writerId: z.uuid(),
      status: z.enum(["active", "blocked", "declined"]),
      previousStatus: z.enum(writerStatuses),
    }),
  )
  .handler(async ({ data }) => {
    const db = getDb();
    const { writerId, status } = data;
    const recipient = await db.transaction(async (tx) => {
      const {
        rows: [writer],
      } = await tx.execute<{
        id: string;
        name: string;
        email: string;
        status: WriterStatus;
        eligible: boolean;
      }>(sql`
        select w.user_id as id, w.name, w.status, a.email,
          (a.email_confirmed_at is not null and (a.banned_until is null or a.banned_until <= now())) as eligible
        from public.writer_profiles w join auth.users a on a.id::text = w.user_id
        where w.user_id = ${writerId} and a.deleted_at is null
          and a.raw_app_meta_data->'roles' ? 'writer'
          and not (a.raw_app_meta_data->'roles' ? 'admin')
        for update of w
      `);
      if (!writer) throw new Error("This writer account is unavailable.");
      if (writer.status === "restricted")
        throw new Error(
          "Review this writer’s verification to change their access.",
        );
      if (writer.status !== data.previousStatus && writer.status !== status)
        throw new Error(
          "This writer’s status changed. Refresh the list and review the account again.",
        );
      if (status === "blocked") {
        if (writer.status === "pending")
          throw new Error("Review the writer’s application first.");
        await tx
          .update(writerProfiles)
          .set({ status })
          .where(eq(writerProfiles.userId, writerId));
        return null;
      }
      if (!writer.eligible)
        throw new Error("This writer needs a confirmed email address.");
      const [assessment] = await tx
        .select()
        .from(writerAssessments)
        .where(eq(writerAssessments.writerId, writerId));

      if (status === "declined") {
        if (writer.status !== "pending" || !assessment?.essaySubmittedAt)
          throw new Error("This application is no longer awaiting a decision.");
        if (!assessment.declinedAt) {
          await tx
            .update(writerAssessments)
            .set({ declinedAt: new Date() })
            .where(eq(writerAssessments.writerId, writerId));
        }
        return null;
      }
      if (
        writer.status === "pending" &&
        (!assessment?.essaySubmittedAt || assessment.declinedAt)
      )
        throw new Error(
          "Review the submitted essay before approving this writer.",
        );
      if (writer.status !== "active")
        await tx
          .update(writerProfiles)
          .set({ status })
          .where(eq(writerProfiles.userId, writerId));
      return assessment?.essaySubmittedAt &&
        !assessment.approvalEmailQueuedAt &&
        !assessment.declinedAt
        ? writer
        : null;
    });

    let approvalEmail: "queued" | "pending" | null = null;
    if (recipient) {
      try {
        if (!gmailSenderConfig("writerswave"))
          throw new Error("WritersWave email delivery is unavailable.");
        const origin =
          writerSiteOrigin() ?? "https://app.writerswave.workers.dev";
        await queueAccountEmails("writer-approval-" + writerId, [
          writerApprovalMessage(recipient, origin),
        ]);
        await db
          .update(writerAssessments)
          .set({ approvalEmailQueuedAt: new Date() })
          .where(
            and(
              eq(writerAssessments.writerId, writerId),
              isNull(writerAssessments.approvalEmailQueuedAt),
            ),
          );
        approvalEmail = "queued";
      } catch {
        console.warn("A WritersWave approval email could not be queued.");
        approvalEmail = "pending";
      }
    }
    return { status, approvalEmail };
  });
