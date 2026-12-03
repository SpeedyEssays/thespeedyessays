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
import {
  maxWriterVerificationFileBytes,
  writerVerificationEvidenceKinds,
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
  deadline: writerVerifications.dueAt,
  submitted: writerVerifications.submittedAt,
  reviewed: writerVerifications.reviewedAt,
};

function verificationView<
  T extends { deadline: Date; submitted: Date | null; reviewed: Date | null },
>({ deadline, submitted, reviewed, ...record }: T) {
  return {
    ...record,
    deadline: deadline.toISOString(),
    submitted: submitted?.toISOString() ?? null,
    reviewed: reviewed?.toISOString() ?? null,
  };
}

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
    .file()
    .max(maxWriterVerificationFileBytes, "Choose a file up to 5 MB.")
    .optional(),
});

async function readVerificationDocument(file: File) {
  const bytes = Buffer.from(await file.arrayBuffer());
  const extension = file.name.toLowerCase().split(".").at(-1);
  const pdf =
    extension === "pdf" && bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  const jpeg =
    (extension === "jpg" || extension === "jpeg") &&
    bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const png =
    extension === "png" &&
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (bytes.length < 5 || (!pdf && !jpeg && !png))
    throw new Error("Choose a valid PDF, JPEG or PNG file.");
  const name = Array.from(file.name, (char) =>
    char < " " || char.charCodeAt(0) === 127 || char === "/" || char === "\\"
      ? "_"
      : char,
  )
    .join("")
    .trim()
    .slice(0, 200);
  return { document: bytes, documentName: name };
}

export const submitWriterVerification = createServerFn({ method: "POST" })
  .middleware([requireWriterAccount])
  .validator((form: FormData) =>
    submissionInput.parse(Object.fromEntries(form)),
  )
  .handler(async ({ data, context }) => {
    if (context.user.writerStatus !== "restricted")
      throw new Error("This verification request is unavailable.");
    const evidence = data.document
      ? await readVerificationDocument(data.document)
      : null;
    return getDb().transaction(async (tx) => {
      const [writer] = await tx
        .select({ status: writerProfiles.status })
        .from(writerProfiles)
        .where(eq(writerProfiles.userId, context.user.id))
        .for("update");
      if (writer?.status !== "restricted")
        throw new Error("This verification request is unavailable.");
      const [request] = await tx
        .select({
          status: writerVerifications.status,
          kind: writerVerifications.evidenceKind,
        })
        .from(writerVerifications)
        .where(
          and(
            eq(writerVerifications.id, data.id),
            eq(writerVerifications.writerId, context.user.id),
          ),
        );
      if (request?.status === "submitted") return { submitted: true };
      if (request?.status !== "requested")
        throw new Error("This verification request is unavailable.");
      if (request.kind === "written" && !data.note)
        throw new Error("Enter the written response requested by Support.");
      if (request.kind !== "written" && !evidence)
        throw new Error("Choose the document requested by Support.");

      const [submitted] = await tx
        .update(writerVerifications)
        .set({ status: "submitted", submittedAt: sql`statement_timestamp()` })
        .where(
          and(
            eq(writerVerifications.id, data.id),
            gt(writerVerifications.dueAt, sql`statement_timestamp()`),
          ),
        )
        .returning({ id: writerVerifications.id });
      if (!submitted) throw new Error("The verification deadline has passed.");

      try {
        await tx.insert(writerVerificationEvidence).values({
          verificationId: submitted.id,
          note: data.note,
          ...(request.kind !== "written" ? evidence : null),
        });
      } catch {
        throw new Error(
          "Your verification response couldn’t be saved. Please try again.",
        );
      }
      return { submitted: true };
    });
  });

export const getStaffWriterVerification = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(writerInput)
  .handler(async ({ data }) => {
    const [request] = await getDb()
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
      .orderBy(desc(writerVerifications.createdAt))
      .limit(1);
    return request ? verificationView(request) : null;
  });

export const reviewWriterVerification = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    writerInput.extend({
      id: z.uuid(),
      outcome: z.enum(["cleared", "blocked"]),
    }),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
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
        .delete(writerVerificationEvidence)
        .where(eq(writerVerificationEvidence.verificationId, request.id));
      await tx
        .update(writerProfiles)
        .set({ status: data.outcome === "cleared" ? "active" : "blocked" })
        .where(eq(writerProfiles.userId, data.writerId));
    }),
  );
