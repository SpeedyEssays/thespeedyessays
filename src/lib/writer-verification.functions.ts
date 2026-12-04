import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  writerProfiles,
  writerVerificationEvidence,
  writerVerifications,
} from "../../db/schema";
import { requireAdmin, requireWriterAccount } from "./identity.functions";
import { supabaseServerClient } from "./session.server";
import { saveWriterVerification } from "./writer-verification.server";
import { dispatchWriterDecisionEmail } from "./writer-decision-email.server";
import {
  writerVerificationBucket,
  writerVerificationEvidenceKinds,
  writerVerificationFileType,
  writerVerificationHours,
  writerVerificationReasons,
} from "./writer-verification";

const writerInput = z.object({ writerId: z.uuid() });
const openStatuses = ["requested", "submitted"] as const;
const verificationFields = {
  id: writerVerifications.id,
  reason: writerVerifications.reason,
  evidenceKind: writerVerifications.evidenceKind,
  instructions: writerVerifications.instructions,
  status: writerVerifications.status,
  requested: writerVerifications.createdAt,
  deadline: writerVerifications.dueAt,
  submitted: writerVerifications.submittedAt,
  reviewed: writerVerifications.reviewedAt,
};

function verificationView<
  T extends {
    requested: Date;
    deadline: Date;
    submitted: Date | null;
    reviewed: Date | null;
  },
>({ requested, deadline, submitted, reviewed, ...record }: T) {
  return {
    ...record,
    requested: requested.toISOString(),
    deadline: deadline.toISOString(),
    submitted: submitted?.toISOString() ?? null,
    reviewed: reviewed?.toISOString() ?? null,
  };
}

export const listMyWriterVerifications = createServerFn({ method: "GET" })
  .middleware([requireWriterAccount])
  .handler(async ({ context }) => {
    const requests = await getDb()
      .select(verificationFields)
      .from(writerVerifications)
      .where(eq(writerVerifications.writerId, context.user.id))
      .orderBy(desc(writerVerifications.createdAt));
    return requests.map(verificationView);
  });

export const getWriterVerification = createServerFn({ method: "GET" })
  .middleware([requireWriterAccount])
  .handler(async ({ context }) => {
    if (context.user.writerStatus !== "restricted") return null;
    const [request] = await getDb()
      .select(verificationFields)
      .from(writerVerifications)
      .where(
        and(
          eq(writerVerifications.writerId, context.user.id),
          inArray(writerVerifications.status, openStatuses),
        ),
      );
    if (!request)
      throw new Error(
        "Your verification request couldn’t load. Contact Support for help.",
      );
    return verificationView(request);
  });

export const requestWriterVerification = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    writerInput.extend({
      reason: z.enum(writerVerificationReasons),
      evidenceKind: z.enum(writerVerificationEvidenceKinds),
      instructions: z.string().trim().min(5).max(1500),
      hours: z.literal(writerVerificationHours),
    }),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const [writer] = await tx
        .select({ status: writerProfiles.status })
        .from(writerProfiles)
        .where(eq(writerProfiles.userId, data.writerId))
        .for("update");
      if (writer?.status !== "active")
        throw new Error("Choose an active writer account.");
      const [request] = await tx
        .insert(writerVerifications)
        .values({
          writerId: data.writerId,
          reason: data.reason,
          evidenceKind: data.evidenceKind,
          instructions: data.instructions,
          createdBy: context.user.id,
          dueAt: sql`now() + ${data.hours}::integer * interval '1 hour'`,
        })
        .returning();
      await tx
        .update(writerProfiles)
        .set({ status: "restricted" })
        .where(eq(writerProfiles.userId, data.writerId));
      return { deadline: request.dueAt.toISOString() };
    }),
  );

const submissionInput = z.object({
  id: z.uuid(),
  note: z.string().trim().max(2000),
  document: z
    .object({ uploadId: z.uuid(), name: z.string().trim().min(1).max(255) })
    .optional(),
});

async function readVerificationDocument(
  id: string,
  document: NonNullable<z.infer<typeof submissionInput>["document"]>,
) {
  const path = `${id}/${document.uploadId}`;
  const { data } = await supabaseServerClient()
    .storage.from(writerVerificationBucket)
    .download(path, {}, { cache: "no-store" })
    .asStream();
  if (!data)
    throw new Error(
      "The uploaded document couldn’t be read. Please try again.",
    );

  const header = new Uint8Array(8);
  const reader = data.getReader();
  let length = 0;
  try {
    while (length < header.length) {
      const { done, value } = await reader.read();
      if (done) break;
      const bytes = value.subarray(0, header.length - length);
      header.set(bytes, length);
      length += bytes.length;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const contentType = writerVerificationFileType(
    document.name,
    header.subarray(0, length),
  );
  if (!contentType) throw new Error("Choose a valid PDF, JPEG or PNG file.");
  return {
    name: Array.from(document.name, (char) =>
      char < " " || char.charCodeAt(0) === 127 || char === "/" || char === "\\"
        ? "_"
        : char,
    ).join(""),
    path,
    contentType,
  };
}

export const submitWriterVerification = createServerFn({ method: "POST" })
  .middleware([requireWriterAccount])
  .validator(submissionInput)
  .handler(async ({ data, context }) => {
    if (context.user.writerStatus !== "restricted")
      throw new Error("This verification request is unavailable.");
    const lookup = () =>
      getDb()
        .select({
          status: writerVerifications.status,
          evidenceKind: writerVerifications.evidenceKind,
        })
        .from(writerVerifications)
        .where(
          and(
            eq(writerVerifications.id, data.id),
            eq(writerVerifications.writerId, context.user.id),
          ),
        );
    const [request] = await lookup();
    if (request?.status === "submitted") return { submitted: true };
    if (request?.status !== "requested")
      throw new Error("This verification request is unavailable.");

    // A retry may coincide with another tab completing the submission.
    const document =
      request.evidenceKind !== "written" && data.document
        ? await readVerificationDocument(data.id, data.document).catch(
            async (error: unknown) => {
              const [latest] = await lookup();
              if (latest?.status === "submitted") return null;
              throw error;
            },
          )
        : null;
    return saveWriterVerification({
      id: data.id,
      writerId: context.user.id,
      note: data.note,
      document,
    });
  });

export const listStaffWriterVerifications = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(writerInput)
  .handler(async ({ data }) => {
    const requests = await getDb()
      .select({
        ...verificationFields,
        note: writerVerificationEvidence.note,
        documentName: writerVerificationEvidence.documentName,
      })
      .from(writerVerifications)
      .leftJoin(
        writerVerificationEvidence,
        eq(writerVerificationEvidence.verificationId, writerVerifications.id),
      )
      .where(eq(writerVerifications.writerId, data.writerId))
      .orderBy(desc(writerVerifications.createdAt));
    return requests.map(verificationView);
  });

export const reviewWriterVerification = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    writerInput.extend({
      id: z.uuid(),
      outcome: z.enum(["cleared", "blocked"]),
    }),
  )
  .handler(async ({ data, context }) => {
    await getDb().transaction(async (tx) => {
      const [writer] = await tx
        .select({ status: writerProfiles.status })
        .from(writerProfiles)
        .where(eq(writerProfiles.userId, data.writerId))
        .for("update");
      if (writer?.status !== "restricted")
        throw new Error(
          "This writer’s verification has already been resolved.",
        );
      const [request] = await tx
        .update(writerVerifications)
        .set({
          status: data.outcome,
          reviewedAt: sql`statement_timestamp()`,
          reviewedBy: context.user.id,
        })
        .where(
          and(
            eq(writerVerifications.id, data.id),
            eq(writerVerifications.writerId, data.writerId),
            or(
              eq(writerVerifications.status, "submitted"),
              and(
                eq(writerVerifications.status, "requested"),
                gt(writerVerifications.dueAt, sql`statement_timestamp()`),
              ),
            ),
          ),
        )
        .returning({ id: writerVerifications.id });
      if (!request)
        throw new Error(
          "This request has changed. Refresh the writer account and try again.",
        );
      await tx
        .update(writerProfiles)
        .set({ status: data.outcome === "cleared" ? "active" : "blocked" })
        .where(eq(writerProfiles.userId, data.writerId));
    });
    if (data.outcome === "blocked")
      await dispatchWriterDecisionEmail(data.writerId, true);
  });
