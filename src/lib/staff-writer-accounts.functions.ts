import { createServerFn } from "@tanstack/react-start";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { writerAssessments, writerProfiles } from "../../db/schema";
import { checkGmail, gmailSenderConfig } from "./gmail-sender.server";
import { requireAdmin } from "./identity.functions";
import { writerAssessmentStage } from "./writer-assessment";
import {
  decisionEmailRetryWindowMs,
  type WriterApplicationDecision,
} from "./writer-decision-email";
import { deliverWriterDecisionEmails } from "./writer-decision-email.server";
import type { WriterVerificationStatus } from "./writer-verification";
import { writerStatuses, type WriterStatus } from "./writers";

type DecisionEmail = {
  decision: WriterApplicationDecision;
  state: "queued" | "sent" | "legacy" | "needs-review";
  issue: string | null;
};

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
      decisionEmailSentAt: Date | null;
      decisionEmailUncertainSince: Date | null;
      decisionEmailFailure: string | null;
    }>(sql`
      select w.user_id as id, w.name, w.writer_number as "writerNumber", a.email, w.status,
        a.email_confirmed_at is not null as verified, v.status as "verificationStatus",
        s.quiz_started_at as "quizStartedAt",
        s.quiz_submitted_at as "quizSubmittedAt", s.essay_started_at as "essayStartedAt",
        s.essay_submitted_at as "essaySubmittedAt", s.declined_at as "declinedAt",
        s.approval_email_queued_at as "approvalEmailQueuedAt",
        s.decision_email_sent_at as "decisionEmailSentAt",
        s.decision_email_uncertain_since as "decisionEmailUncertainSince",
        s.decision_email_failure as "decisionEmailFailure"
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
        decisionEmailSentAt,
        decisionEmailUncertainSince,
        decisionEmailFailure,
        ...profile
      }) => {
        const submitted = essaySubmittedAt !== null;
        let decisionEmail: DecisionEmail | null = null;
        if (
          submitted &&
          (declinedAt ||
            profile.status === "active" ||
            decisionEmailSentAt ||
            approvalEmailQueuedAt)
        ) {
          const needsReview =
            decisionEmailUncertainSince &&
            now.getTime() - new Date(decisionEmailUncertainSince).getTime() >=
              decisionEmailRetryWindowMs;
          decisionEmail = {
            decision: declinedAt ? "declined" : "approved",
            state: decisionEmailSentAt
              ? "sent"
              : approvalEmailQueuedAt
                ? "legacy"
                : needsReview
                  ? "needs-review"
                  : "queued",
            issue: decisionEmailFailure,
          };
        }
        return {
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
          submitted,
          decisionEmail,
        };
      },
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
    const emailQueued = await db.transaction(async (tx) => {
      const {
        rows: [writer],
      } = await tx.execute<{
        status: WriterStatus;
        eligible: boolean;
      }>(sql`
        select w.status,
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
        return false;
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
        return assessment.decisionEmailSentAt === null;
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
      return Boolean(
        assessment?.essaySubmittedAt &&
        !assessment.approvalEmailQueuedAt &&
        !assessment.decisionEmailSentAt &&
        !assessment.declinedAt,
      );
    });

    return {
      status,
      decisionEmail: emailQueued
        ? gmailSenderConfig("writerswave")
          ? "queued"
          : "not-configured"
        : null,
    } as const;
  });

export const retryWriterDecisionEmail = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(z.object({ writerId: z.uuid() }))
  .handler(({ data }) => deliverWriterDecisionEmails(data.writerId));

export const checkWriterDecisionGmail = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .handler(() => {
    const config = gmailSenderConfig("writerswave");
    return config ? checkGmail(config) : "not-configured";
  });
