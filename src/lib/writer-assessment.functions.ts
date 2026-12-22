import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  writerApplicationDocuments,
  writerAssessments,
  writerProfiles,
} from "../../db/schema";
import { requireAdmin, requireWriter } from "./identity.functions";
import { writerAccountBlocked } from "./portal-access";
import {
  hasRequiredWriterDocuments,
  writerApplicationFormats,
  writerApplicationKinds,
  writerIdentityKinds,
} from "./writer-application";
import {
  privateWriterMimeType,
  writerPrivateUploadInput,
} from "./writer-private-files";
import { verifyWriterPrivateUploads } from "./writer-private-files.server";
import {
  writerAssessmentDeadline,
  writerAssessmentStage,
  writerEssayMaxLength,
  writerEssayMinutes,
  writerEssayWordCount,
  writerEssayWords,
  writerQuizLength,
  writerQuizMinutes,
} from "./writer-assessment";
import {
  gradeWriterQuiz,
  randomWriterEssayPrompt,
  writerQuizQuestions,
} from "./writer-questions.server";

type Applicant = Pick<
  typeof writerProfiles.$inferSelect,
  "userId" | "name" | "status"
>;
type Assessment = typeof writerAssessments.$inferSelect;

function assessmentView(applicant: Applicant, assessment: Assessment | null) {
  if (applicant.status === "blocked") throw new Error(writerAccountBlocked);
  const now = new Date();
  const stage =
    applicant.status === "active"
      ? ("approved" as const)
      : writerAssessmentStage(assessment, now);
  const deadline =
    stage === "quiz" && assessment?.quizStartedAt
      ? writerAssessmentDeadline(assessment.quizStartedAt, writerQuizMinutes)
      : stage === "essay" && assessment?.essayStartedAt
        ? writerAssessmentDeadline(
            assessment.essayStartedAt,
            writerEssayMinutes,
          )
        : null;
  return {
    applicantId: applicant.userId,
    name: applicant.name,
    stage,
    invited: Boolean(assessment?.invitedAt),
    score: assessment?.score ?? null,
    serverNow: now.toISOString(),
    deadline: deadline?.toISOString() ?? null,
    questions: stage === "quiz" ? writerQuizQuestions() : [],
    prompt: stage === "essay" ? (assessment?.essayPrompt ?? null) : null,
  };
}

export const getWriterAssessment = createServerFn({ method: "GET" })
  .middleware([requireWriter])
  .handler(async ({ context }) => {
    const [result] = await getDb()
      .select({ applicant: writerProfiles, assessment: writerAssessments })
      .from(writerProfiles)
      .leftJoin(
        writerAssessments,
        eq(writerAssessments.writerId, writerProfiles.userId),
      )
      .where(eq(writerProfiles.userId, context.user.id));
    if (!result)
      throw new Error("Your WritersWave application is unavailable.");
    return assessmentView(result.applicant, result.assessment);
  });

export const advanceWriterAssessment = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("start-quiz") }),
      z.object({
        action: z.literal("submit-quiz"),
        answers: z
          .array(z.number().int().min(0).max(3))
          .length(writerQuizLength),
      }),
      z.object({ action: z.literal("start-essay") }),
      z.object({
        action: z.literal("submit-essay"),
        essay: z
          .string()
          .trim()
          .max(writerEssayMaxLength)
          .refine(
            (essay) => writerEssayWordCount(essay) === writerEssayWords,
            "Write exactly 200 words.",
          ),
      }),
      z.object({
        action: z.literal("submit-documents"),
        identityKind: z.enum(writerIdentityKinds),
        identityValid: z.literal(true),
        documents: z
          .array(
            writerPrivateUploadInput.extend({
              kind: z.enum(writerApplicationKinds),
            }),
          )
          .min(5)
          .max(6)
          .refine((documents) => {
            const kinds = documents.map((file) => file.kind);
            return (
              hasRequiredWriterDocuments(kinds) &&
              new Set(kinds).size === documents.length &&
              new Set(documents.map((file) => file.id)).size ===
                documents.length
            );
          }, "Upload an ID, a qualification, and three samples in the requested styles."),
      }),
    ]),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const applicantId = context.user.id;
      const [applicant] = await tx
        .select()
        .from(writerProfiles)
        .where(eq(writerProfiles.userId, applicantId))
        .for("update");
      if (!applicant)
        throw new Error("Your WritersWave application is unavailable.");
      if (applicant.status !== "pending")
        return assessmentView(applicant, null);

      const [assessment] = await tx
        .select()
        .from(writerAssessments)
        .where(eq(writerAssessments.writerId, applicantId));
      const now = new Date();
      const stage = writerAssessmentStage(assessment ?? null, now);
      if (data.action === "start-quiz" && stage === "intro") {
        const [started] = await tx
          .insert(writerAssessments)
          .values({ writerId: applicantId, quizStartedAt: now })
          .returning();
        return assessmentView(applicant, started);
      }
      if (!assessment)
        throw new Error("Start the quiz to begin your application.");

      let changes: Partial<Assessment> | undefined;
      if (data.action === "submit-quiz" && stage === "quiz") {
        changes = {
          quizSubmittedAt: now,
          score: gradeWriterQuiz(data.answers),
        };
      }
      if (data.action === "start-essay" && stage === "essay-ready") {
        changes = {
          essayStartedAt: now,
          essayPrompt: randomWriterEssayPrompt(),
        };
      }
      if (data.action === "submit-essay" && stage === "essay") {
        changes = { essaySubmittedAt: now, essay: data.essay };
      }
      if (data.action === "submit-documents" && stage === "documents") {
        await verifyWriterPrivateUploads(
          tx,
          applicantId,
          "application",
          data.documents.map((file) => ({
            ...file,
            mimeType: privateWriterMimeType(
              file.name,
              writerApplicationFormats(file.kind),
            ),
          })),
        );
        await tx.insert(writerApplicationDocuments).values(
          data.documents.map((file) => ({
            ...file,
            writerId: applicantId,
            identityKind: file.kind === "identity" ? data.identityKind : null,
          })),
        );
        changes = { documentsSubmittedAt: now };
      }
      if (!changes) return assessmentView(applicant, assessment);
      const [updated] = await tx
        .update(writerAssessments)
        .set(changes)
        .where(eq(writerAssessments.writerId, applicantId))
        .returning();
      return assessmentView(applicant, updated);
    }),
  );

export const getWriterAssessmentForStaff = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(z.object({ writerId: z.uuid() }))
  .handler(async ({ data }) => {
    const [assessment] = await getDb()
      .select()
      .from(writerAssessments)
      .where(eq(writerAssessments.writerId, data.writerId));
    const submittedAt =
      assessment?.essaySubmittedAt ?? assessment?.documentsSubmittedAt;
    if (!assessment || !submittedAt)
      throw new Error("This writer’s application is still in progress.");
    return {
      invited: assessment.invitedAt !== null,
      score: assessment.score,
      prompt: assessment.essayPrompt,
      essay: assessment.essay,
      submittedAt: submittedAt.toISOString(),
      documents: assessment.documentsSubmittedAt
        ? await applicationDocuments(data.writerId)
        : [],
      documentsSubmitted: Boolean(assessment.documentsSubmittedAt),
      declined: assessment.declinedAt !== null,
    };
  });

function applicationDocuments(writerId: string) {
  return getDb()
    .select({
      id: writerApplicationDocuments.id,
      kind: writerApplicationDocuments.kind,
      identityKind: writerApplicationDocuments.identityKind,
      name: writerApplicationDocuments.name,
      size: writerApplicationDocuments.size,
    })
    .from(writerApplicationDocuments)
    .where(eq(writerApplicationDocuments.writerId, writerId));
}

export const getMyApprovedWriterDocuments = createServerFn({ method: "GET" })
  .middleware([requireWriter])
  .handler(({ context }) =>
    context.user.writerStatus === "active"
      ? applicationDocuments(context.user.id).then((documents) =>
          documents.map(({ kind }) => ({ kind })),
        )
      : [],
  );
