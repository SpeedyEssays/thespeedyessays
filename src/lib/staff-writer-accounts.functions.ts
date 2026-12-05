import { createServerFn } from "@tanstack/react-start";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  writerAssessments,
  writerBlockNotices,
  writerProfiles,
} from "../../db/schema";
import { checkGmail, sendGmail } from "./gmail-sender.server";
import { requireAdmin, requireStaffManager } from "./identity.functions";
import { writerAssessmentStage } from "./writer-assessment";
import {
  decisionEmailRetryWindowMs,
  writerGmailAddress,
  writerBlockReasons,
  writerBlockReasonText,
  type WriterEmailDecision,
} from "./writer-decision-email";
import {
  deliverWriterDecisionEmails,
  dispatchWriterDecisionEmail,
} from "./writer-decision-email.server";
import {
  getWriterGmailConnection,
  saveWriterGmailConnection,
} from "./writer-gmail.server";
import type { WriterVerificationStatus } from "./writer-verification";
import { normalizeWriterPhone } from "./writer-phone";
import {
  writerStatuses,
  writerTierOptions,
  writerTiers,
  type WriterStatus,
  type WriterTier,
} from "./writers";

type DecisionEmail = {
  decision: WriterEmailDecision;
  state: "queued" | "sent" | "legacy" | "needs-review";
  issue: string | null;
};

export const listStaffWriters = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { rows } = await getDb().execute<{
      id: string;
      name: string;
      phone: string | null;
      writerNumber: number;
      email: string;
      status: WriterStatus;
      tier: WriterTier;
      tierRevision: number;
      verified: boolean;
      online: boolean;
      verificationStatus: WriterVerificationStatus | null;
      invitedAt: Date | null;
      quizStartedAt: Date | null;
      quizSubmittedAt: Date | null;
      essayStartedAt: Date | null;
      essaySubmittedAt: Date | null;
      documentsSubmittedAt: Date | null;
      declinedAt: Date | null;
      approvalEmailQueuedAt: Date | null;
      blockRecorded: boolean;
      decisionEmailSentAt: Date | null;
      decisionEmailUncertainSince: Date | null;
      decisionEmailFailure: string | null;
    }>(sql`
      select w.user_id as id, w.name, w.phone, w.writer_number as "writerNumber", a.email, w.status, w.tier,
        w.tier_revision as "tierRevision",
        a.email_confirmed_at is not null as verified, v.status as "verificationStatus",
        coalesce(p.last_seen_at >= now() - interval '90 seconds', false)
          and w.status <> 'blocked' and a.email_confirmed_at is not null
          and (a.banned_until is null or a.banned_until <= now()) as online,
        s.invited_at as "invitedAt", s.quiz_started_at as "quizStartedAt",
        s.quiz_submitted_at as "quizSubmittedAt", s.essay_started_at as "essayStartedAt",
        s.essay_submitted_at as "essaySubmittedAt", s.documents_submitted_at as "documentsSubmittedAt", s.declined_at as "declinedAt",
        b.id is not null as "blockRecorded",
        case when b.id is null then s.approval_email_queued_at end as "approvalEmailQueuedAt",
        case when b.id is null then s.decision_email_sent_at else b.decision_email_sent_at end as "decisionEmailSentAt",
        case when b.id is null then s.decision_email_uncertain_since else b.decision_email_uncertain_since end as "decisionEmailUncertainSince",
        case when b.id is null then s.decision_email_failure else b.decision_email_failure end as "decisionEmailFailure"
      from public.writer_profiles w
      join auth.users a on a.id::text = w.user_id
      left join public.writer_presence p on p.writer_id = w.user_id
      left join public.writer_assessments s on s.writer_id = w.user_id
      left join public.writer_block_notices b on b.writer_id = w.user_id and w.status = 'blocked'
      left join lateral (
        select status from public.writer_verifications
        where writer_id = w.user_id order by created_at desc limit 1
      ) v on true
      where a.deleted_at is null and a.raw_app_meta_data->'roles' ? 'writer'
        and not (a.raw_app_meta_data->'roles' ? 'admin')
      order by case
        when w.status = 'pending' and s.documents_submitted_at is not null and s.declined_at is null then 0
        when w.status = 'pending' and s.declined_at is null then 1
        else 2
      end, coalesce(s.essay_submitted_at, s.invited_at, w.created_at) desc, w.user_id
    `);
    const now = new Date();
    return rows.map(
      ({
        invitedAt,
        quizStartedAt,
        quizSubmittedAt,
        essayStartedAt,
        essaySubmittedAt,
        documentsSubmittedAt,
        declinedAt,
        approvalEmailQueuedAt,
        blockRecorded,
        decisionEmailSentAt,
        decisionEmailUncertainSince,
        decisionEmailFailure,
        ...profile
      }) => {
        const submitted =
          essaySubmittedAt !== null || documentsSubmittedAt !== null;
        let decisionEmail: DecisionEmail | null = null;
        if (
          blockRecorded ||
          (submitted &&
            (declinedAt ||
              profile.status === "active" ||
              decisionEmailSentAt ||
              approvalEmailQueuedAt))
        ) {
          const needsReview =
            decisionEmailUncertainSince &&
            now.getTime() - new Date(decisionEmailUncertainSince).getTime() >=
              decisionEmailRetryWindowMs;
          decisionEmail = {
            decision: blockRecorded
              ? "blocked"
              : declinedAt
                ? "declined"
                : "approved",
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
          invited: invitedAt !== null,
          assessment: writerAssessmentStage(
            quizStartedAt || invitedAt
              ? {
                  invitedAt,
                  quizStartedAt: quizStartedAt && new Date(quizStartedAt),
                  quizSubmittedAt,
                  essayStartedAt: essayStartedAt && new Date(essayStartedAt),
                  essaySubmittedAt,
                  documentsSubmittedAt,
                  declinedAt,
                }
              : null,
            now,
          ),
          submitted,
          documentsSubmitted: Boolean(documentsSubmittedAt),
          decisionEmail,
        };
      },
    );
  });

export const editStaffWriterProfile = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z.object({
      writerId: z.uuid(),
      name: z.string().trim().min(1).max(100),
      phone: z.string().trim().max(40),
    }),
  )
  .handler(async ({ data }) => {
    const phone = normalizeWriterPhone(data.phone);
    if (!phone)
      throw new Error("Enter a valid phone number with its country code.");
    const [writer] = await getDb()
      .update(writerProfiles)
      .set({ name: data.name, phone: phone.phone, phoneCountry: phone.country })
      .where(
        and(
          eq(writerProfiles.userId, data.writerId),
          sql`exists (
        select 1 from auth.users a where a.id = ${data.writerId}::uuid and a.deleted_at is null
          and a.raw_app_meta_data->'roles' ? 'writer' and not (a.raw_app_meta_data->'roles' ? 'admin')
      )`,
        ),
      )
      .returning({ id: writerProfiles.userId });
    if (!writer) throw new Error("This writer account is unavailable.");
  });

export const changeStaffWriterTier = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z
      .object({
        writerId: z.uuid(),
        currentTier: z.enum(writerTiers),
        currentTierRevision: z.number().int().nonnegative(),
        tier: z.enum(writerTiers),
      })
      .refine(({ currentTier, tier }) => currentTier !== tier, {
        message: "Choose a different writer level.",
        path: ["tier"],
      }),
  )
  .handler(async ({ data, context }) => {
    if (
      !writerTierOptions(
        data.currentTier,
        context.user.canManageStaff,
      ).includes(data.tier)
    )
      throw new Error("Only Staff Managers can promote writers.");

    const [writer] = await getDb()
      .update(writerProfiles)
      .set({ tier: data.tier })
      .where(
        and(
          eq(writerProfiles.userId, data.writerId),
          eq(writerProfiles.tier, data.currentTier),
          eq(writerProfiles.tierRevision, data.currentTierRevision),
          sql`exists (
            select 1 from auth.users a where a.id = ${data.writerId}::uuid
              and a.deleted_at is null and a.raw_app_meta_data->'roles' ? 'writer'
              and not (a.raw_app_meta_data->'roles' ? 'admin')
          )`,
        ),
      )
      .returning({ tier: writerProfiles.tier });
    if (!writer)
      throw new Error(
        "The writer’s level changed or the account is unavailable. Refresh and try again.",
      );
    return writer;
  });

export const changeWriterStatus = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z.object({
      writerId: z.uuid(),
      status: z.enum(["active", "blocked", "declined"]),
      previousStatus: z.enum(writerStatuses),
      blockReason: z.enum(writerBlockReasons).optional(),
      blockDetail: z.string().trim().max(500).optional(),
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
        if (writer.status === "blocked") return false;
        if (writer.status === "pending")
          throw new Error("Review the writer’s application first.");
        const reason = data.blockReason;
        const detail =
          reason === "other"
            ? data.blockDetail
            : reason && writerBlockReasonText[reason];
        if (!detail || detail.length < 5)
          throw new Error(
            "Choose or describe the reason for blocking the account.",
          );
        await tx
          .update(writerProfiles)
          .set({ status })
          .where(eq(writerProfiles.userId, writerId));
        await tx
          .update(writerBlockNotices)
          .set({ reason: detail })
          .where(eq(writerBlockNotices.writerId, writerId));
        return true;
      }
      if (!writer.eligible)
        throw new Error("This writer needs a confirmed email address.");
      const [assessment] = await tx
        .select()
        .from(writerAssessments)
        .where(eq(writerAssessments.writerId, writerId));

      if (status === "declined") {
        if (
          writer.status !== "pending" ||
          !assessment ||
          (!assessment.documentsSubmittedAt && !assessment.declinedAt)
        )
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
        (!assessment?.documentsSubmittedAt || assessment.declinedAt)
      )
        throw new Error(
          "Review the submitted application before approving this writer.",
        );
      if (writer.status !== "active")
        await tx
          .update(writerProfiles)
          .set({ status })
          .where(eq(writerProfiles.userId, writerId));
      return Boolean(
        (assessment?.essaySubmittedAt || assessment?.documentsSubmittedAt) &&
        !assessment.approvalEmailQueuedAt &&
        !assessment.decisionEmailSentAt &&
        !assessment.declinedAt,
      );
    });

    return {
      status,
      decisionEmail: emailQueued
        ? await dispatchWriterDecisionEmail(writerId, status === "blocked")
        : null,
    } as const;
  });

export const retryWriterDecisionEmail = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(z.object({ writerId: z.uuid(), blocked: z.boolean().optional() }))
  .handler(({ data }) =>
    deliverWriterDecisionEmails(data.writerId, data.blocked),
  );

export const checkWriterDecisionGmail = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { config, issue } = await getWriterGmailConnection();
    return config ? checkGmail(config) : issue;
  });

export const connectWriterDecisionGmail = createServerFn({ method: "POST" })
  .middleware([requireStaffManager])
  .validator(
    z.object({
      url: z.string().trim().min(1).max(512),
      secret: z.string().trim().min(1).max(128),
    }),
  )
  .handler(({ data }) => saveWriterGmailConnection(data.url, data.secret));

export const testWriterGmailDelivery = createServerFn({ method: "POST" })
  .middleware([requireStaffManager])
  .handler(async () => {
    const { config, issue } = await getWriterGmailConnection();
    if (!config) return issue;
    return sendGmail(config, {
      id: "test:writer-gmail:" + crypto.randomUUID(),
      to: writerGmailAddress,
      subject: "WritersWave Gmail delivery test",
      text:
        "This WritersWave test email confirms that your connected mailbox can send writer notifications. Check that the From address is " +
        writerGmailAddress +
        ".",
      sender: "writerswave",
    });
  });
