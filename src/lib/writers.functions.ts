import { createServerFn } from "@tanstack/react-start";
import {
  and,
  count,
  desc,
  eq,
  exists,
  isNull,
  lte,
  ne,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { sendGmail } from "./gmail-sender.server";
import { writerAccountMessage } from "./writer-account-email.server";
import { getWriterGmailConnection, writerMailOrigin } from "./writer-gmail.server";
import {
  orders,
  orderFeedback,
  writerAnnouncements,
  writerApplications,
  writerAssignments,
  writerExtensions,
  writerFiles,
  writerMessages,
  writerPriceIncreases,
  writerProfiles,
  writerSupportFiles,
} from "../../db/schema";
import {
  privateWriterMimeType,
  writerChatFields,
  writerChatFormats,
  writerPrivateUploadInput,
  writerSupportFileKinds,
} from "./writer-private-files";
import {
  verifyWriterPrivateUploads,
  writerChatAttachmentValues,
  writerChatAttachmentView,
} from "./writer-private-files.server";
import {
  storedOrderFileSize,
  writerOrderFileKey,
  writerSubmissionTarget,
} from "./files.server";
import { requireAdmin, requireUser, requireWriter } from "./identity.functions";
import { orderCode, orderFileAccept } from "./orders";
import { supabaseServerClient } from "./session.server";
import { supportNameInput, supportNameRequired } from "./support-name";
import { writerBalance } from "./writer-finance.server";
import {
  extendWriterDeadline,
  writerExtensionMaximum,
  writerExtensionMinimum,
} from "./writer-extension";
import {
  assignedWriterDeadline,
  greetWriter,
  writerChannels,
  writerFeeCents,
  writerFileKinds,
  writerOrderFilesVisible,
  writerRating30,
  writerRejectionReasons,
  writerTierDetails,
  type WriterTier,
} from "./writers";
import {
  assignedWriterMaterials,
  customerDeadline,
  ensureActiveWriter,
  findLiveAssignment,
  findWriterAssignment,
  getWriterProfile,
  marketOrderFilter,
  readOrderByCode,
  requireWriterAssignment,
  writerDocuments,
  writerExtensionRequests,
  writerFinalSubmissionQuery,
  writableWriterOrder,
  writerOrderSummary,
  writerOrderSummaryFields,
  writerOrderWorkloads,
  writerSupportDocuments,
  writerMessageNotifications,
  writerThreadAccess,
  type WriterDb,
} from "./writers.server";

const orderInput = z.object({ code: z.string().trim().min(1).max(20) });
const assignmentInput = z.object({ assignmentId: z.uuid() });
const priceChangeInput = assignmentInput.extend({ requestId: z.uuid() });
const priceCentsInput = z.number().int().min(0).max(2_147_483_647);
const threadInput = assignmentInput.extend({ channel: z.enum(writerChannels) });
const writerUploadInput = assignmentInput.extend({ fileId: z.uuid() });
const fileName = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((name) => {
    const extension = name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0];
    return (
      extension &&
      orderFileAccept.split(",").includes(extension) &&
      !/[\\/]/.test(name) &&
      Array.from(name).every(
        (char) => char >= " " && char.charCodeAt(0) !== 127,
      )
    );
  }, "Choose a supported file name.");

export const getWriterWorkspace = createServerFn({ method: "GET" })
  .middleware([requireWriter])
  .handler(async ({ context }) => {
    const profile = await getWriterProfile(context.user.id);
    const account = {
      name: profile?.name ?? context.user.name ?? "Writer",
      email: context.user.email,
      phone: profile?.phone ?? "",
      phoneCountry: profile?.phoneCountry ?? null,
      writerNumber: profile?.writerNumber ?? null,
      status: profile?.status ?? ("pending" as const),
      tier: profile?.tier ?? ("beginner" as const),
      tierRevision: profile?.tierRevision ?? 0,
    };
    if (account.status !== "active") return { account, work: null };

    const db = getDb();
    const now = new Date();
    const writerId = context.user.id;
    const [
      openOrders,
      jobs,
      [totals],
      messages,
      feedback,
      announcements,
      balanceCents,
    ] = await Promise.all([
      db
        .select({
          ...writerOrderSummaryFields,
          appliedAt: writerApplications.appliedAt,
        })
        .from(orders)
        .leftJoin(
          writerApplications,
          and(
            eq(orders.id, writerApplications.orderId),
            eq(writerApplications.writerId, writerId),
            eq(writerApplications.tierRevision, account.tierRevision),
          ),
        )
        .where(marketOrderFilter(db))
        .orderBy(
          sql`${writerApplications.appliedAt} desc nulls last`,
          desc(orders.createdAt),
          desc(orders.id),
        ),
      db
        .select({
          order: writerOrderSummaryFields,
          assignment: writerAssignments,
          submitted: exists(writerFinalSubmissionQuery(db)),
        })
        .from(writerAssignments)
        .innerJoin(orders, eq(orders.id, writerAssignments.orderId))
        .where(eq(writerAssignments.writerId, writerId))
        .orderBy(desc(writerAssignments.assignedAt)),
      db
        .select({
          delivered: sql<number>`coalesce(sum(${writerAssignments.feeCents}::bigint + ${writerAssignments.feeIncreaseCents})
            filter (where ${orders.status} = 'completed' and ${orders.approvedAt} is null), 0)::float8`,
        })
        .from(writerAssignments)
        .innerJoin(orders, eq(orders.id, writerAssignments.orderId))
        .where(
          and(
            eq(writerAssignments.writerId, writerId),
            isNull(writerAssignments.releasedAt),
            eq(writerAssignments.decision, "accepted"),
          ),
        ),
      writerMessageNotifications(db, writerId),
      db
        .select({
          orderId: orders.id,
          topic: orders.topic,
          rating: orderFeedback.rating,
          comment: orderFeedback.comment,
          at: orderFeedback.updatedAt,
        })
        .from(orderFeedback)
        .innerJoin(orders, eq(orders.id, orderFeedback.orderId))
        .innerJoin(writerAssignments, eq(writerAssignments.orderId, orders.id))
        .where(
          and(
            eq(writerAssignments.writerId, writerId),
            isNull(writerAssignments.releasedAt),
            eq(writerAssignments.decision, "accepted"),
          ),
        )
        .orderBy(
          desc(
            sql`coalesce(${orders.approvedAt}, ${orders.deliveredAt}, ${orderFeedback.createdAt})`,
          ),
          desc(orders.id),
        )
        .limit(100),
      db
        .select({
          id: writerAnnouncements.id,
          title: writerAnnouncements.title,
          body: writerAnnouncements.body,
          at: writerAnnouncements.createdAt,
        })
        .from(writerAnnouncements)
        .where(isNull(writerAnnouncements.removedAt))
        .orderBy(desc(writerAnnouncements.createdAt))
        .limit(60),
      writerBalance(db, writerId),
    ]);
    const market: ReturnType<typeof writerOrderSummary>[] = [];
    const applied: typeof market = [];
    for (const { appliedAt, ...order } of openOrders) {
      const list = appliedAt ? applied : market;
      list.push(writerOrderSummary(order, now, account.tier));
    }
    return {
      account,
      work: {
        market,
        applied,
        assigned: jobs.map(({ order, assignment, submitted }) =>
          writerOrderSummary(
            order,
            now,
            account.tier,
            assignment,
            Boolean(submitted),
          ),
        ),
        balanceCents,
        deliveredCents: totals?.delivered ?? 0,
        messages,
        messageCount: new Set(
          messages.filter((item) => item.unread > 0).map((item) => item.code),
        ).size,
        feedback: feedback.map(({ orderId, at, ...item }) => ({
          ...item,
          code: orderCode(orderId),
          at: at.toISOString(),
        })),
        rating30: writerRating30(feedback.map((item) => item.rating)),
        announcements: announcements.map(({ at, ...item }) => ({
          ...item,
          at: at.toISOString(),
          unread:
            !profile?.announcementsReadAt || at > profile.announcementsReadAt,
        })),
      },
    };
  });

export const getWriterWorkOrder = createServerFn({ method: "GET" })
  .middleware([requireWriter])
  .validator(orderInput)
  .handler(async ({ data, context }) => {
    const db = getDb();
    const profile = await ensureActiveWriter(db, context.user.id);
    const order = await readOrderByCode(db, data.code);
    const assignment = await findLiveAssignment(db, order.id);
    const now = new Date();
    if (
      assignment
        ? assignment.writerId !== context.user.id
        : !writableWriterOrder(order.status)
    )
      throw new Error("This order is no longer available to you.");

    const filesVisible =
      Boolean(assignment) && writerOrderFilesVisible(order.status);
    const [applied, documents, extensions, materials, supportFiles] =
      await Promise.all([
        db
          .select({ id: writerApplications.orderId })
          .from(writerApplications)
          .where(
            and(
              eq(writerApplications.orderId, order.id),
              eq(writerApplications.writerId, context.user.id),
              eq(writerApplications.tierRevision, profile.tierRevision),
            ),
          ),
        assignment && filesVisible ? writerDocuments(db, assignment.id) : [],
        assignment ? writerExtensionRequests(db, assignment.id) : [],
        filesVisible ? assignedWriterMaterials(order.id) : [],
        assignment && filesVisible
          ? writerSupportDocuments(db, order.id, assignment.id)
          : [],
      ]);
    const revisionStart =
      order.status === "revision"
        ? (assignment?.revisionStartedAt?.toISOString() ??
          order.updatedAt.toISOString())
        : null;
    const submitted = documents.some(
      (file) =>
        file.kind === "final" && (!revisionStart || file.at >= revisionStart),
    );
    return {
      ...writerOrderSummary(
        order,
        now,
        profile.tier,
        assignment ?? undefined,
        submitted,
      ),
      applied: applied.length > 0,
      tierRevision: profile.tierRevision,
      submitted,
      brief: {
        level: order.level,
        style: order.style,
        sources: order.sources,
        service: order.service,
        language: order.language,
        software: order.software,
        softwareDetails: order.softwareDetails,
        instructions: order.instructions,
        speakerNotes: order.extras.speakerNotes === true,
        abstractPage: order.extras.abstractPage === true,
        draftPreview: order.extras.draftPreview === true,
      },
      documents,
      extensions: filesVisible
        ? extensions
        : extensions.map((item) => ({
            ...item,
            draftId: null,
            draftName: null,
          })),
      materials,
      supportFiles,
      filesVisible,
    };
  });

export const applyForWriterOrder = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(
    orderInput.extend({ tierRevision: z.number().int().nonnegative() }),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const order = await readOrderByCode(tx, data.code, true);
      const profile = await ensureActiveWriter(tx, context.user.id, true);
      if (data.tierRevision !== profile.tierRevision)
        throw new Error(
          "Your writer level changed. Review the updated price and apply again.",
        );
      if (
        !writableWriterOrder(order.status) ||
        (await findLiveAssignment(tx, order.id))
      )
        throw new Error("This order is no longer open for applications.");
      await tx
        .insert(writerApplications)
        .values({
          orderId: order.id,
          writerId: context.user.id,
          tierRevision: profile.tierRevision,
        })
        .onConflictDoUpdate({
          target: [writerApplications.orderId, writerApplications.writerId],
          set: {
            tierRevision: profile.tierRevision,
            appliedAt: sql`clock_timestamp()`,
          },
          setWhere: ne(writerApplications.tierRevision, profile.tierRevision),
        });
      return { applied: true };
    }),
  );

export const assignWriterOrder = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    orderInput.extend({
      writerId: z.uuid(),
      tierRevision: z.number().int().nonnegative(),
    }),
  )
  .handler(async ({ data, context }) => {
    const result = await getDb().transaction(async (tx) => {
      const order = await readOrderByCode(tx, data.code, true);
      const current = await findLiveAssignment(tx, order.id);
      if (current?.writerId === data.writerId)
        return { assignmentId: current.id, notification: null };
      if (current)
        throw new Error("A writer is already assigned to this order.");
      const now = new Date();
      if (!writableWriterOrder(order.status))
        throw new Error("This order is closed to writer assignments.");
      const profile = await ensureActiveWriter(tx, data.writerId, true);
      if (data.tierRevision !== profile.tierRevision)
        throw new Error(
          "This writer’s level changed. Check the updated price before sending an offer.",
        );
      const [writer] = await activeWriterAccounts(tx, data.writerId);
      if (!writer) throw new Error("Choose an approved writer account.");
      const [assignment] = await tx
        .insert(writerAssignments)
        .values({
          writerId: writer.id,
          orderId: order.id,
          assignedBy: context.user.id,
          feeCents: writerFeeCents(order.priceCents, profile.tier),
          sharePercent: writerTierDetails[profile.tier].sharePercent,
          dueAt: assignedWriterDeadline(customerDeadline(order), now),
          assignedAt: now,
          decision: "offered",
          revisionStartedAt: order.status === "revision" ? now : null,
        })
        .returning();
      return {
        assignmentId: assignment.id,
        notification: { name: writer.name, email: writer.email },
      };
    });
    // Notify only after the new offer has committed; never roll back an offer for email failure.
    if (result.notification) {
      try {
        const { config } = await getWriterGmailConnection();
        if (config) {
          const href = new URL("/account", writerMailOrigin());
          href.searchParams.set("next", "/writers?view=messages");
          const status = await sendGmail(config, writerAccountMessage({
            id: "writer-assignment:" + result.assignmentId,
            to: result.notification.email,
            name: result.notification.name,
            subject: "New assignment offer | " + data.code,
            description: "Great news! Our Support Team has selected you for a new writing assignment. Order reference: " + data.code + ". Your next assignment awaits!",
            action: { label: "Review & confirm assignment", href: href.href },
            nextSteps: "Sign in to WritersWave, open Messages, review the order requirements, payment and deadline, then accept or decline the offer. We look forward to your excellent work.",
            securityEmail: false,
          }));
          if (status !== "queued") console.warn("Writer assignment email delivery:", status);
        } else {
          console.warn("Writer assignment email: sender unavailable");
        }
      } catch {
        console.warn("Writer assignment email delivery failed");
      }
    }
    return { assignmentId: result.assignmentId };
  });

export const respondToWriterOffer = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(
    z.discriminatedUnion("decision", [
      assignmentInput.extend({ decision: z.literal("accepted") }),
      assignmentInput.extend({
        decision: z.literal("rejected"),
        reason: z.enum(writerRejectionReasons),
      }),
    ]),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const { order, assignment } = await findWriterAssignment(
        tx,
        data.assignmentId,
        true,
      );
      if (assignment.writerId !== context.user.id)
        throw new Error("This assignment is unavailable.");
      await ensureActiveWriter(tx, context.user.id, true);
      if (
        assignment.decision === data.decision &&
        (!assignment.releasedAt || data.decision === "rejected")
      )
        return { decision: data.decision };
      if (assignment.releasedAt || assignment.decision !== "offered")
        throw new Error("This offer has already been answered or withdrawn.");
      const now = new Date();
      if (data.decision === "accepted" && !writableWriterOrder(order.status))
        throw new Error("This order is closed to writer assignments.");

      const [answered] = await tx
        .update(writerAssignments)
        .set(
          data.decision === "rejected"
            ? {
                decision: "rejected",
                decidedAt: now,
                releasedAt: now,
                rejectionReason: data.reason,
              }
            : {
                decision: "accepted",
                decidedAt: now,
              },
        )
        .where(
          and(
            eq(writerAssignments.id, assignment.id),
            eq(writerAssignments.decision, "offered"),
            isNull(writerAssignments.releasedAt),
          ),
        )
        .returning();
      if (!answered)
        throw new Error("This offer has already been answered or withdrawn.");
      if (
        data.decision === "accepted" &&
        (order.status === "paid" || order.status === "writer-assigned")
      )
        await tx
          .update(orders)
          .set({ status: "in-progress", updatedAt: now })
          .where(eq(orders.id, order.id));
      return { decision: data.decision };
    }),
  );

export const releaseWriterOrder = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(assignmentInput)
  .handler(async ({ data }) => {
    const notification = await getDb().transaction(async (tx) => {
      const { order, assignment } = await findWriterAssignment(
        tx,
        data.assignmentId,
        true,
      );
      if (order.status === "completed" || order.status === "approved")
        throw new Error("This order has already been delivered.");
      if (assignment.releasedAt) return null;
      const now = new Date();
      await tx
        .update(writerAssignments)
        .set({ releasedAt: now })
        .where(eq(writerAssignments.id, assignment.id));
      await tx
        .update(writerExtensions)
        .set({ status: "declined", reviewedAt: now })
        .where(
          and(
            eq(writerExtensions.assignmentId, assignment.id),
            eq(writerExtensions.status, "pending"),
          ),
        );
      return { writerId: assignment.writerId, code: orderCode(order.id) };
    });
    if (!notification) return;
    try {
      const { rows: [writer] } = await getDb().execute<{ name: string; email: string }>(sql`
        select w.name, a.email from public.writer_profiles w
        join auth.users a on a.id::text = w.user_id
        where w.user_id = ${notification.writerId}
          and a.deleted_at is null and a.email_confirmed_at is not null
          and a.raw_app_meta_data->'roles' ? 'writer'
          and not (a.raw_app_meta_data->'roles' ? 'admin')
      `);
      if (!writer?.email) return;
      const { config } = await getWriterGmailConnection();
      if (!config) { console.warn("Writer release email: sender unavailable"); return; }
      const status = await sendGmail(config, writerAccountMessage({
        id: "writer-release:" + data.assignmentId,
        to: writer.email,
        name: writer.name,
        subject: "Assignment update | Released from order " + notification.code,
        description: "Our Support Team has released you from order " + notification.code + ". You are no longer required to work on this order. It may be allocated to another writer.",
        action: { label: "Sign in & contact Support", href: new URL("/account", writerMailOrigin()).href },
        nextSteps: "Still interested in this assignment? Please contact our Support Team through Live Chat to confirm whether the order is still available for reassignment. Thank you for your understanding and professionalism. We look forward to working with you on future assignments.",
        securityEmail: false,
      }));
      if (status !== "queued") console.warn("Writer release email delivery:", status);
    } catch { console.warn("Writer release email delivery failed"); }
  });

export const startWriterFileUpload = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(writerUploadInput)
  .handler(async ({ data, context }) => {
    const { order } = await requireWriterAssignment(
      getDb(),
      context.user.id,
      data.assignmentId,
    );
    if (!writableWriterOrder(order.status))
      throw new Error("This assignment is closed to submissions.");
    const key = writerOrderFileKey(data.assignmentId, data.fileId);
    if (
      typeof (await storedOrderFileSize(
        key,
        supabaseServerClient().storage,
      )) === "number"
    )
      return null;
    return writerSubmissionTarget(data.assignmentId, data.fileId);
  });

export const finishWriterFileUpload = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(
    writerUploadInput.extend({
      name: fileName,
      size: z
        .number()
        .int()
        .positive()
        .max(50 * 1024 * 1024),
      kind: z.enum(writerFileKinds),
    }),
  )
  .handler(async ({ data, context }) => {
    const db = getDb();
    await requireWriterAssignment(db, context.user.id, data.assignmentId);
    const key = writerOrderFileKey(data.assignmentId, data.fileId);
    if (
      (await storedOrderFileSize(key, supabaseServerClient().storage)) !==
      data.size
    )
      throw new Error(
        "The upload has not finished. Select the file and try again.",
      );
    return db.transaction(async (tx) => {
      await requireWriterAssignment(
        tx,
        context.user.id,
        data.assignmentId,
        true,
      );
      await tx
        .insert(writerFiles)
        .values({
          id: data.fileId,
          assignmentId: data.assignmentId,
          name: data.name,
          size: data.size,
          kind: data.kind,
          blobKey: key,
        })
        .onConflictDoNothing();
      const [file] = await tx
        .select()
        .from(writerFiles)
        .where(eq(writerFiles.id, data.fileId));
      if (
        !file ||
        file.blobKey !== key ||
        file.name !== data.name ||
        file.kind !== data.kind ||
        file.size !== data.size
      )
        throw new Error(
          "This upload reference is already in use. Select the file again.",
        );
      return { id: file.id };
    });
  });

export const shareWriterSupportFile = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    assignmentInput.extend({
      file: writerPrivateUploadInput,
      kind: z.enum(writerSupportFileKinds),
      note: z.string().trim().max(2000),
    }),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const { order, assignment } = await findWriterAssignment(
        tx,
        data.assignmentId,
        true,
      );
      if (
        assignment.releasedAt ||
        assignment.decision === "rejected" ||
        order.status === "cancelled"
      )
        throw new Error(
          "Choose a current writer assignment to share this file.",
        );
      const { id, name, size } = data.file;
      await verifyWriterPrivateUploads(
        tx,
        context.user.id,
        "support",
        [
          {
            ...data.file,
            mimeType: privateWriterMimeType(name, writerChatFormats),
          },
        ],
        assignment.id,
      );
      const [saved] = await tx
        .insert(writerSupportFiles)
        .values({
          id,
          name,
          size,
          assignmentId: assignment.id,
          kind: data.kind,
          uploadedBy: context.user.id,
        })
        .onConflictDoNothing({ target: writerSupportFiles.id })
        .returning();
      if (!saved) {
        const [existing] = await tx
          .select({ id: writerSupportFiles.id })
          .from(writerSupportFiles)
          .where(
            and(
              eq(writerSupportFiles.id, id),
              eq(writerSupportFiles.assignmentId, assignment.id),
              eq(writerSupportFiles.uploadedBy, context.user.id),
              eq(writerSupportFiles.name, name),
              eq(writerSupportFiles.size, size),
              eq(writerSupportFiles.kind, data.kind),
            ),
          );
        if (!existing) throw new Error("Select the file again to share it.");
        return;
      }

      const notice = writerOrderFilesVisible(order.status)
        ? "A new file is available under Support Files."
        : "Support saved a file for this order. It will appear under Support Files if the order returns for revision.";
      await tx.insert(writerMessages).values({
        assignmentId: assignment.id,
        channel: "team",
        sender: "staff",
        supportName: context.user.supportName,
        body: greetWriter(data.note ? notice + "\n\n" + data.note : notice),
      });
    }),
  );

export const requestWriterExtension = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(
    assignmentInput.extend({
      draftId: z.uuid(),
      hours: z.number().int().min(1).max(336),
      reason: z.string().trim().min(5).max(2000),
    }),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const { order, assignment } = await requireWriterAssignment(
        tx,
        context.user.id,
        data.assignmentId,
        true,
      );
      const [draft] = await tx
        .select({ id: writerFiles.id })
        .from(writerFiles)
        .where(
          and(
            eq(writerFiles.id, data.draftId),
            eq(writerFiles.assignmentId, assignment.id),
            eq(writerFiles.kind, "draft"),
          ),
        );
      if (!draft) throw new Error("Upload a draft for this assignment first.");
      const due = extendWriterDeadline(
        assignment.dueAt,
        new Date(),
        data.hours * 60,
      );
      if (due > customerDeadline(order))
        throw new Error(
          "That extension is too long for this order. Request less time or message Support.",
        );
      const [request] = await tx
        .insert(writerExtensions)
        .values({
          assignmentId: assignment.id,
          draftId: draft.id,
          requestedDueAt: due,
          reason: data.reason,
        })
        .onConflictDoNothing()
        .returning();
      if (!request)
        throw new Error(
          "An extension request is already awaiting staff review.",
        );
      return { id: request.id };
    }),
  );

export const reviewWriterExtension = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z.object({
      requestId: z.uuid(),
      approve: z.boolean(),
      minutes: z
        .number()
        .int()
        .min(writerExtensionMinimum)
        .max(writerExtensionMaximum)
        .optional(),
    }),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const [key] = await tx
        .select({ assignmentId: writerExtensions.assignmentId })
        .from(writerExtensions)
        .where(eq(writerExtensions.id, data.requestId));
      if (!key) throw new Error("Extension request not found.");
      const { order, assignment } = await findWriterAssignment(
        tx,
        key.assignmentId,
        true,
      );
      const [request] = await tx
        .select()
        .from(writerExtensions)
        .where(eq(writerExtensions.id, data.requestId));
      if (request?.status !== "pending")
        throw new Error("This request has already been reviewed.");
      const now = new Date();
      let grantedDueAt: Date | null = null;
      if (data.approve) {
        await ensureActiveWriter(tx, assignment.writerId, true);
        grantedDueAt =
          data.minutes === undefined
            ? request.requestedDueAt
            : extendWriterDeadline(assignment.dueAt, now, data.minutes);
        if (
          assignment.releasedAt ||
          assignment.decision !== "accepted" ||
          !writableWriterOrder(order.status) ||
          grantedDueAt <= now ||
          grantedDueAt <= assignment.dueAt ||
          (data.minutes === undefined && grantedDueAt > customerDeadline(order))
        )
          throw new Error(
            "Choose an extension that fits this active assignment.",
          );
        await tx
          .update(writerAssignments)
          .set({ dueAt: grantedDueAt })
          .where(eq(writerAssignments.id, assignment.id));
      }
      await tx
        .update(writerExtensions)
        .set({
          status: data.approve ? "approved" : "declined",
          grantedDueAt,
          reviewedAt: now,
          reviewedBy: context.user.id,
        })
        .where(eq(writerExtensions.id, request.id));
    }),
  );

export const getWriterThread = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(threadInput)
  .handler(async ({ data, context }) => {
    const db = getDb();
    const access = await writerThreadAccess(
      db,
      context.user,
      data.assignmentId,
      data.channel,
    );
    const rows = await db
      .select({ message: writerMessages, writerName: writerProfiles.name })
      .from(writerMessages)
      .innerJoin(
        writerAssignments,
        eq(writerAssignments.id, writerMessages.assignmentId),
      )
      .innerJoin(
        writerProfiles,
        eq(writerProfiles.userId, writerAssignments.writerId),
      )
      .where(
        and(
          eq(writerMessages.assignmentId, data.assignmentId),
          eq(writerMessages.channel, data.channel),
          isNull(writerMessages.removedAt),
        ),
      )
      .orderBy(desc(writerMessages.id))
      .limit(200);
    return rows
      .reverse()
      .filter(({ message }) => access.filesVisible || message.body)
      .map(({ message: row, writerName }) => ({
        id: row.id,
        sender: row.sender,
        supportName: row.supportName,
        writerName:
          data.channel === "team" && row.sender === "writer"
            ? writerName
            : null,
        attachment:
          data.channel === "team" && access.filesVisible
            ? writerChatAttachmentView("order", row)
            : null,
        body: row.body,
        at: row.createdAt.toISOString(),
        readAt: row.readAt?.toISOString() ?? null,
      }));
  });

export const sendWriterMessage = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    threadInput
      .extend(writerChatFields.shape)
      .refine(
        ({ body, attachment }) => Boolean(body || attachment),
        "Write a message or attach a file.",
      ),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const actor = await writerThreadAccess(
        tx,
        context.user,
        data.assignmentId,
        data.channel,
        true,
      );
      if (!actor.writable) throw new Error("This conversation is read-only.");
      if (
        data.attachment &&
        (data.channel !== "team" || actor.sender !== "writer")
      )
        throw new Error(
          "Writers can attach files only in conversations with Support.",
        );
      if (data.attachment && !actor.filesVisible)
        throw new Error(
          "Order attachments reopen if the order returns for revision.",
        );
      const attachment = await writerChatAttachmentValues(
        tx,
        context.user.id,
        data.attachment,
      );
      const supportName =
        actor.sender === "staff"
          ? supportNameInput.safeParse(
              context.user.supportName ?? context.user.name?.split(/\s+/, 1)[0],
            )
          : undefined;
      if (supportName && !supportName.success)
        throw new Error(supportNameRequired);
      const [message] = await tx
        .insert(writerMessages)
        .values({
          assignmentId: data.assignmentId,
          channel: data.channel,
          sender: actor.sender,
          body: actor.sender === "staff" ? greetWriter(data.body) : data.body,
          supportName: supportName?.data,
          ...attachment,
        })
        .onConflictDoNothing({ target: writerMessages.attachmentId })
        .returning();
      if (!message && data.attachment) {
        const [existing] = await tx
          .select({ id: writerMessages.id })
          .from(writerMessages)
          .where(
            and(
              eq(writerMessages.attachmentId, data.attachment.id),
              eq(writerMessages.assignmentId, data.assignmentId),
            ),
          );
        if (!existing)
          throw new Error(
            "Choose the attachment again to send it in this conversation.",
          );
      }
    }),
  );

export const removeWriterSupportReply = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    assignmentInput.extend({
      messageId: z.number().int().positive().max(2147483647),
    }),
  )
  .handler(async ({ data, context }) => {
    await getDb()
      .update(writerMessages)
      .set({ removedAt: sql`now()`, removedBy: context.user.id })
      .where(
        and(
          eq(writerMessages.id, data.messageId),
          eq(writerMessages.assignmentId, data.assignmentId),
          eq(writerMessages.sender, "staff"),
          eq(writerMessages.channel, "team"),
          isNull(writerMessages.removedAt),
        ),
      );
  });

export const markWriterThreadRead = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    threadInput.extend({
      through: z.number().int().positive().max(2147483647),
      only: z.boolean().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const db = getDb();
    const actor = await writerThreadAccess(
      db,
      context.user,
      data.assignmentId,
      data.channel,
    );
    if (!actor.readReceipt) return;
    await db
      .update(writerMessages)
      .set({ readAt: sql`now()` })
      .where(
        and(
          eq(writerMessages.assignmentId, data.assignmentId),
          eq(writerMessages.channel, data.channel),
          ne(writerMessages.sender, actor.sender),
          data.only
            ? eq(writerMessages.id, data.through)
            : lte(writerMessages.id, data.through),
          isNull(writerMessages.readAt),
          isNull(writerMessages.removedAt),
        ),
      );
  });

export const getCustomerWriterChat = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(orderInput)
  .handler(async ({ data, context }) => {
    if (context.user.isWriter || context.user.isAdmin) return null;
    const db = getDb();
    const order = await readOrderByCode(db, data.code);
    if (order.userId !== context.user.id) return null;
    const assignment = await findLiveAssignment(db, order.id);
    if (assignment?.decision !== "accepted") return null;
    const actor = await writerThreadAccess(
      db,
      context.user,
      assignment.id,
      "client",
    );
    const [unread] = await db
      .select({ messages: count() })
      .from(writerMessages)
      .where(
        and(
          eq(writerMessages.assignmentId, assignment.id),
          eq(writerMessages.channel, "client"),
          eq(writerMessages.sender, "writer"),
          isNull(writerMessages.removedAt),
          isNull(writerMessages.readAt),
        ),
      );
    return {
      assignmentId: assignment.id,
      writable: actor.writable,
      unread: unread?.messages ?? 0,
    };
  });

export const increaseWriterPrice = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    priceChangeInput.extend({
      amountCents: priceCentsInput.positive(),
    }),
  )
  .handler(async ({ data, context }) => {
    const {
      rows: [result],
    } = await getDb().execute<{
      outcome: string;
      total_cents: number | null;
    }>(sql`
      select * from writerswave_private.increase_writer_price(
        ${data.assignmentId}::uuid, ${data.requestId}::uuid, ${data.amountCents}::integer,
        ${context.user.id}::text
      )
    `);
    if (result?.outcome === "saved" && result.total_cents !== null)
      return { feeCents: result.total_cents };
    if (result?.outcome === "invalid-amount")
      throw new Error("Enter a valid increase in USD.");
    if (result?.outcome === "request-used")
      throw new Error(
        "This request was already used. Close the form and try again.",
      );
    throw new Error("This writer assignment is unavailable.");
  });

export const correctWriterPriceIncrease = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    priceChangeInput.extend({
      increaseId: z.uuid(),
      previousCents: priceCentsInput,
      amountCents: priceCentsInput,
    }),
  )
  .handler(async ({ data, context }) => {
    const {
      rows: [result],
    } = await getDb().execute<{
      outcome: string;
      total_cents: number | null;
    }>(sql`
      select * from writerswave_private.correct_writer_price_increase(
        ${data.assignmentId}::uuid, ${data.increaseId}::uuid, ${data.requestId}::uuid,
        ${data.previousCents}::integer, ${data.amountCents}::integer, ${context.user.id}::text
      )
    `);
    if (result?.outcome === "saved" && result.total_cents !== null)
      return { feeCents: result.total_cents };
    if (result?.outcome === "stale")
      throw new Error(
        "This increase was updated. Reopen the form to edit the latest amount.",
      );
    if (result?.outcome === "invalid-amount")
      throw new Error("Enter a valid corrected increase in USD.");
    if (result?.outcome === "request-used")
      throw new Error(
        "This request was already used. Reopen the form to try again.",
      );
    throw new Error("This price increase is unavailable.");
  });

export const getStaffWriterOrder = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(orderInput)
  .handler(async ({ data }) => {
    const db = getDb();
    const order = await readOrderByCode(db, data.code);
    const [applications, assignment, olderFiles, rejections] =
      await Promise.all([
        db
          .select({
            writerId: writerProfiles.userId,
            name: writerProfiles.name,
            status: writerProfiles.status,
            tier: writerProfiles.tier,
            tierRevision: writerProfiles.tierRevision,
          })
          .from(writerApplications)
          .innerJoin(
            writerProfiles,
            eq(writerProfiles.userId, writerApplications.writerId),
          )
          .where(
            and(
              eq(writerApplications.orderId, order.id),
              eq(writerApplications.tierRevision, writerProfiles.tierRevision),
            ),
          )
          .orderBy(desc(writerApplications.appliedAt)),
        findLiveAssignment(db, order.id),
        db
          .select({
            id: writerFiles.id,
            kind: writerFiles.kind,
            name: writerFiles.name,
            size: writerFiles.size,
            at: writerFiles.createdAt,
            writer: writerProfiles.name,
          })
          .from(writerFiles)
          .innerJoin(
            writerAssignments,
            eq(writerAssignments.id, writerFiles.assignmentId),
          )
          .innerJoin(
            writerProfiles,
            eq(writerProfiles.userId, writerAssignments.writerId),
          )
          .where(
            and(
              eq(writerAssignments.orderId, order.id),
              sql`${writerAssignments.releasedAt} is not null`,
            ),
          )
          .orderBy(desc(writerFiles.createdAt))
          .limit(50),
        db
          .select({
            id: writerAssignments.id,
            name: writerProfiles.name,
            reason: writerAssignments.rejectionReason,
            at: writerAssignments.decidedAt,
          })
          .from(writerAssignments)
          .innerJoin(
            writerProfiles,
            eq(writerProfiles.userId, writerAssignments.writerId),
          )
          .where(
            and(
              eq(writerAssignments.orderId, order.id),
              eq(writerAssignments.decision, "rejected"),
            ),
          )
          .orderBy(desc(writerAssignments.decidedAt))
          .limit(10),
      ]);
    const now = new Date();
    const assignmentIssue = writableWriterOrder(order.status) ? null : "closed";
    const [
      profile,
      documents,
      extensions,
      eligibleWriters,
      priceIncreases,
      supportFiles,
    ] = await Promise.all([
      assignment ? getWriterProfile(assignment.writerId) : null,
      assignment ? writerDocuments(db, assignment.id) : [],
      assignment ? writerExtensionRequests(db, assignment.id) : [],
      !assignment && !assignmentIssue ? activeWriterAccounts(db) : [],
      assignment && order.status !== "cancelled"
        ? db
            .select({
              id: writerPriceIncreases.id,
              cents: sql<number>`coalesce(${writerPriceIncreases.correctedCents}, ${writerPriceIncreases.cents})`,
              originalCents: writerPriceIncreases.cents,
              createdAt: writerPriceIncreases.createdAt,
            })
            .from(writerPriceIncreases)
            .where(eq(writerPriceIncreases.assignmentId, assignment.id))
            .orderBy(
              desc(writerPriceIncreases.createdAt),
              desc(writerPriceIncreases.id),
            )
        : [],
      writerSupportDocuments(db, order.id),
    ]);
    const candidates = assignment
      ? []
      : [
          ...new Set([
            ...applications.map((writer) => writer.writerId),
            ...eligibleWriters.map((writer) => writer.id),
          ]),
        ];
    const workloads = await writerOrderWorkloads(db, candidates);
    const noOpenOrders = { inProgress: 0, onRevision: 0 };
    return {
      applications: applications.map((writer) => ({
        ...writer,
        offerCents: writerFeeCents(order.priceCents, writer.tier),
        workload: workloads.get(writer.writerId) ?? noOpenOrders,
      })),
      eligibleWriters: eligibleWriters.map((writer) => ({
        ...writer,
        offerCents: writerFeeCents(order.priceCents, writer.tier),
        workload: workloads.get(writer.id) ?? noOpenOrders,
      })),
      assignmentIssue,
      overdue: !assignmentIssue && customerDeadline(order) <= now,
      paid: Boolean(order.paidAt),
      releaseAllowed:
        order.status !== "completed" && order.status !== "approved",
      assigned: assignment
        ? {
            id: assignment.id,
            name: profile?.name ?? "Writer",
            blocked: profile?.status === "blocked",
            feeCents: assignment.feeCents + assignment.feeIncreaseCents,
            deadline: assignment.dueAt.toISOString(),
            decision: assignment.decision,
            canMessage: order.status !== "cancelled",
          }
        : null,
      documents,
      extensions,
      supportFiles,
      filesVisibleToWriter: writerOrderFilesVisible(order.status),
      priceIncreases: priceIncreases.map((increase) => ({
        ...increase,
        createdAt: increase.createdAt.toISOString(),
      })),
      rejections: rejections.map((row) => ({
        ...row,
        at: row.at?.toISOString() ?? null,
      })),
      olderFiles: olderFiles.map(({ at, ...file }) => ({
        ...file,
        at: at.toISOString(),
      })),
    };
  });

async function activeWriterAccounts(db: WriterDb, writerId?: string) {
  const result = await db.execute<{
    id: string;
    name: string;
    email: string;
    tier: WriterTier;
    tierRevision: number;
  }>(sql`
    select w.user_id as id, w.name, a.email, w.tier, w.tier_revision as "tierRevision"
    from public.writer_profiles w join auth.users a on a.id::text = w.user_id
    where w.status = 'active' and a.deleted_at is null
      and a.email_confirmed_at is not null and a.raw_app_meta_data->'roles' ? 'writer'
      and not (a.raw_app_meta_data->'roles' ? 'admin')
      ${writerId ? sql`and w.user_id = ${writerId}` : sql``}
    order by lower(w.name), w.user_id
  `);
  return result.rows;
}
