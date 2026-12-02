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
import {
  orders,
  orderFeedback,
  writerAnnouncements,
  writerApplications,
  writerAssignments,
  writerExtensions,
  writerFiles,
  writerMessages,
  writerProfiles,
} from "../../db/schema";
import { messageBody } from "./chat-message";
import { readCustomerPresence } from "./customer-presence.server";
import {
  customerFileUploadToken,
  storedOrderFileSize,
  writerOrderFileKey,
} from "./files.server";
import { requireAdmin, requireUser, requireWriter } from "./identity.functions";
import { orderCode, orderFileAccept } from "./orders";
import { supportNameInput, supportNameRequired } from "./support-name";
import { writerBalance } from "./writer-finance.server";
import {
  assignedWriterDeadline,
  greetWriter,
  writerChannels,
  writerFeeCents,
  writerFileKinds,
  writerRating30,
  writerRejectionReasons,
  writerStatuses,
} from "./writers";
import {
  assignedWriterMaterials,
  availableWriterOrder,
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
  writableWriterOrder,
  writerOrderSummary,
  writerOrderSummaryFields,
  writerThreadAccess,
  type WriterDb,
} from "./writers.server";

const orderInput = z.object({ code: z.string().trim().min(1).max(20) });
const assignmentInput = z.object({ assignmentId: z.uuid() });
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
    };
    if (account.status !== "active") return { account, work: null };

    const db = getDb();
    const now = new Date();
    const writerId = context.user.id;
    const available = marketOrderFilter(db, now);
    const [
      market,
      applied,
      jobs,
      [totals],
      messages,
      feedback,
      announcements,
      balanceCents,
    ] = await Promise.all([
      db
        .select({ ...writerOrderSummaryFields, postedAt: orders.createdAt })
        .from(orders)
        .where(available)
        .orderBy(desc(orders.createdAt), desc(orders.id)),
      db
        .select({ order: writerOrderSummaryFields })
        .from(writerApplications)
        .innerJoin(orders, eq(orders.id, writerApplications.orderId))
        .where(and(eq(writerApplications.writerId, writerId), available))
        .orderBy(desc(writerApplications.appliedAt)),
      db
        .select({
          order: writerOrderSummaryFields,
          assignment: writerAssignments,
          submitted: exists(
            db
              .select({ id: writerFiles.id })
              .from(writerFiles)
              .where(
                and(
                  eq(writerFiles.assignmentId, writerAssignments.id),
                  eq(writerFiles.kind, "final"),
                ),
              ),
          ),
        })
        .from(writerAssignments)
        .innerJoin(orders, eq(orders.id, writerAssignments.orderId))
        .where(eq(writerAssignments.writerId, writerId))
        .orderBy(desc(writerAssignments.assignedAt)),
      db
        .select({
          delivered: sql<number>`coalesce(sum(case when ${orders.status} = 'completed' then ${writerAssignments.feeCents} else 0 end), 0)::float8`,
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
      db
        .select({
          assignmentId: writerMessages.assignmentId,
          messages: count(),
        })
        .from(writerMessages)
        .innerJoin(
          writerAssignments,
          eq(writerAssignments.id, writerMessages.assignmentId),
        )
        .innerJoin(orders, eq(orders.id, writerAssignments.orderId))
        .where(
          and(
            eq(writerAssignments.writerId, writerId),
            isNull(writerAssignments.releasedAt),
            isNull(writerMessages.readAt),
            isNull(writerMessages.removedAt),
            ne(orders.status, "cancelled"),
            ne(writerMessages.sender, "writer"),
          ),
        )
        .groupBy(writerMessages.assignmentId),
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
        .orderBy(desc(writerAnnouncements.createdAt))
        .limit(60),
      writerBalance(db, writerId),
    ]);
    return {
      account,
      work: {
        market: market.map(({ postedAt, ...order }) => ({
          ...writerOrderSummary(order, now),
          postedAt: postedAt.toISOString(),
        })),
        applied: applied.map(({ order }) => writerOrderSummary(order, now)),
        assigned: jobs.map(({ order, assignment, submitted }) =>
          writerOrderSummary(order, now, assignment, Boolean(submitted)),
        ),
        balanceCents,
        deliveredCents: totals?.delivered ?? 0,
        messages,
        unread: messages.reduce((total, item) => total + item.messages, 0),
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
    await ensureActiveWriter(db, context.user.id);
    const order = await readOrderByCode(db, data.code);
    const assignment = await findLiveAssignment(db, order.id);
    const now = new Date();
    if (
      assignment
        ? assignment.writerId !== context.user.id
        : !availableWriterOrder(order, now)
    )
      throw new Error("This order is no longer available to you.");

    const [applied, documents, extensions, materials, customerSeen] =
      await Promise.all([
        db
          .select({ id: writerApplications.orderId })
          .from(writerApplications)
          .where(
            and(
              eq(writerApplications.orderId, order.id),
              eq(writerApplications.writerId, context.user.id),
            ),
          ),
        assignment ? writerDocuments(db, assignment.id) : [],
        assignment ? writerExtensionRequests(db, assignment.id) : [],
        assignment && order.status !== "cancelled"
          ? assignedWriterMaterials(order.id)
          : [],
        assignment?.decision === "accepted" && order.status !== "cancelled"
          ? readCustomerPresence(order.userId)
          : null,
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
      ...writerOrderSummary(order, now, assignment ?? undefined, submitted),
      applied: applied.length > 0,
      submitted,
      lastCustomerSeen: customerSeen?.lastSeenAt ?? null,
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
      extensions,
      materials,
    };
  });

export const applyForWriterOrder = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(orderInput)
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const order = await readOrderByCode(tx, data.code, true);
      await ensureActiveWriter(tx, context.user.id, true);
      if (
        !availableWriterOrder(order, new Date()) ||
        (await findLiveAssignment(tx, order.id))
      )
        throw new Error("This order is no longer open for applications.");
      await tx
        .insert(writerApplications)
        .values({ orderId: order.id, writerId: context.user.id })
        .onConflictDoNothing();
      return { applied: true };
    }),
  );

export const assignWriterOrder = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(orderInput.extend({ writerId: z.uuid() }))
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const order = await readOrderByCode(tx, data.code, true);
      const current = await findLiveAssignment(tx, order.id);
      if (current?.writerId === data.writerId)
        return { assignmentId: current.id };
      if (current)
        throw new Error("A writer is already assigned to this order.");
      const now = new Date();
      if (!writableWriterOrder(order.status))
        throw new Error("This order is closed to writer assignments.");
      if (customerDeadline(order) <= now)
        throw new Error("Update the order deadline before assigning a writer.");
      await ensureActiveWriter(tx, data.writerId, true);
      const [writer] = await activeWriterAccounts(tx, data.writerId);
      if (!writer) throw new Error("Choose an approved writer account.");
      const [assignment] = await tx
        .insert(writerAssignments)
        .values({
          writerId: writer.id,
          orderId: order.id,
          assignedBy: context.user.id,
          feeCents: writerFeeCents(order.priceCents),
          dueAt: assignedWriterDeadline(customerDeadline(order), now),
          assignedAt: now,
          decision: "offered",
          revisionStartedAt: order.status === "revision" ? now : null,
        })
        .returning();
      return { assignmentId: assignment.id };
    }),
  );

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
      if (
        data.decision === "accepted" &&
        (!availableWriterOrder(order, now) || assignment.dueAt <= now)
      )
        throw new Error(
          "This offer’s deadline has passed or the order has changed. Contact Support about a new deadline.",
        );

      await tx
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
        .where(eq(writerAssignments.id, assignment.id));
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
  .handler(({ data }) =>
    getDb().transaction(async (tx) => {
      const { order, assignment } = await findWriterAssignment(
        tx,
        data.assignmentId,
        true,
      );
      if (order.status === "completed" || order.status === "approved")
        throw new Error("This order has already been delivered.");
      if (assignment.releasedAt) return;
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
    }),
  );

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
    if (typeof (await storedOrderFileSize(key)) === "number") return null;
    return customerFileUploadToken(key);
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
    if ((await storedOrderFileSize(key)) !== data.size)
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
      const due = new Date(
        Math.max(assignment.dueAt.getTime(), Date.now()) +
          data.hours * 3_600_000,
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
  .validator(z.object({ requestId: z.uuid(), approve: z.boolean() }))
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
      if (data.approve) {
        await ensureActiveWriter(tx, assignment.writerId, true);
        if (
          assignment.releasedAt ||
          !availableWriterOrder(order, now) ||
          request.requestedDueAt <= now ||
          request.requestedDueAt > customerDeadline(order) ||
          request.requestedDueAt <= assignment.dueAt
        )
          throw new Error("This request no longer fits the order deadline.");
        await tx
          .update(writerAssignments)
          .set({ dueAt: request.requestedDueAt })
          .where(eq(writerAssignments.id, assignment.id));
      }
      await tx
        .update(writerExtensions)
        .set({
          status: data.approve ? "approved" : "declined",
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
    await writerThreadAccess(db, context.user, data.assignmentId, data.channel);
    const rows = await db
      .select()
      .from(writerMessages)
      .where(
        and(
          eq(writerMessages.assignmentId, data.assignmentId),
          eq(writerMessages.channel, data.channel),
          isNull(writerMessages.removedAt),
        ),
      )
      .orderBy(desc(writerMessages.id))
      .limit(200);
    return rows.reverse().map((row) => ({
      id: row.id,
      sender: row.sender,
      supportName: row.supportName,
      body: row.body,
      at: row.createdAt.toISOString(),
      readAt: row.readAt?.toISOString() ?? null,
    }));
  });

export const sendWriterMessage = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(threadInput.extend({ body: messageBody }))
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
      const supportName =
        actor.sender === "staff"
          ? supportNameInput.safeParse(
              context.user.supportName ?? context.user.name?.split(/\s+/, 1)[0],
            )
          : undefined;
      if (supportName && !supportName.success)
        throw new Error(supportNameRequired);
      await tx.insert(writerMessages).values({
        assignmentId: data.assignmentId,
        channel: data.channel,
        sender: actor.sender,
        body: actor.sender === "staff" ? greetWriter(data.body) : data.body,
        supportName: supportName?.data,
      });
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
          lte(writerMessages.id, data.through),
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
          })
          .from(writerApplications)
          .innerJoin(
            writerProfiles,
            eq(writerProfiles.userId, writerApplications.writerId),
          )
          .where(eq(writerApplications.orderId, order.id))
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
    const assignmentIssue = !writableWriterOrder(order.status)
      ? "closed"
      : customerDeadline(order) <= now
        ? "deadline"
        : null;
    const [profile, documents, extensions, eligibleWriters] = await Promise.all(
      [
        assignment ? getWriterProfile(assignment.writerId) : null,
        assignment ? writerDocuments(db, assignment.id) : [],
        assignment ? writerExtensionRequests(db, assignment.id) : [],
        !assignment && !assignmentIssue ? activeWriterAccounts(db) : [],
      ],
    );
    return {
      applications,
      eligibleWriters,
      assignmentIssue,
      paid: Boolean(order.paidAt),
      offerCents: writerFeeCents(order.priceCents),
      releaseAllowed:
        order.status !== "completed" && order.status !== "approved",
      assigned: assignment
        ? {
            id: assignment.id,
            name: profile?.name ?? "Writer",
            blocked: profile?.status === "blocked",
            feeCents: assignment.feeCents,
            deadline: assignment.dueAt.toISOString(),
            decision: assignment.decision,
            canMessage: order.status !== "cancelled",
          }
        : null,
      documents,
      extensions,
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
  }>(sql`
    select w.user_id as id, w.name, a.email
    from public.writer_profiles w join auth.users a on a.id::text = w.user_id
    where w.status = 'active' and a.deleted_at is null
      and a.email_confirmed_at is not null and a.raw_app_meta_data->'roles' ? 'writer'
      and not (a.raw_app_meta_data->'roles' ? 'admin')
      ${writerId ? sql`and w.user_id = ${writerId}` : sql``}
    order by lower(w.name), w.user_id
  `);
  return result.rows;
}

export const listStaffWriters = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const db = getDb();
    const [accounts, extensions, submissions, applications, messages] =
      await Promise.all([
        db.execute<{
          id: string;
          name: string;
          writerNumber: number;
          email: string;
          status: (typeof writerStatuses)[number];
          verified: boolean;
        }>(sql`
        select w.user_id as id, w.name, w.writer_number as "writerNumber", a.email, w.status, a.email_confirmed_at is not null as verified
        from public.writer_profiles w join auth.users a on a.id::text = w.user_id
        where a.deleted_at is null and a.raw_app_meta_data->'roles' ? 'writer'
        order by case w.status when 'pending' then 0 when 'active' then 1 else 2 end, w.created_at desc`),
        db
          .select({
            orderId: writerAssignments.orderId,
            name: writerProfiles.name,
            at: writerExtensions.requestedAt,
          })
          .from(writerExtensions)
          .innerJoin(
            writerAssignments,
            eq(writerAssignments.id, writerExtensions.assignmentId),
          )
          .innerJoin(
            writerProfiles,
            eq(writerProfiles.userId, writerAssignments.writerId),
          )
          .where(
            and(
              eq(writerExtensions.status, "pending"),
              isNull(writerAssignments.releasedAt),
            ),
          )
          .orderBy(desc(writerExtensions.requestedAt))
          .limit(30),
        db
          .select({
            orderId: writerAssignments.orderId,
            name: writerFiles.name,
            kind: writerFiles.kind,
            at: writerFiles.createdAt,
          })
          .from(writerFiles)
          .innerJoin(
            writerAssignments,
            eq(writerAssignments.id, writerFiles.assignmentId),
          )
          .orderBy(desc(writerFiles.createdAt))
          .limit(20),
        db
          .select({ orderId: writerApplications.orderId, applicants: count() })
          .from(writerApplications)
          .innerJoin(orders, eq(orders.id, writerApplications.orderId))
          .innerJoin(
            writerProfiles,
            eq(writerProfiles.userId, writerApplications.writerId),
          )
          .where(
            and(
              eq(writerProfiles.status, "active"),
              marketOrderFilter(db, new Date()),
            ),
          )
          .groupBy(writerApplications.orderId)
          .orderBy(desc(writerApplications.orderId))
          .limit(30),
        db
          .select({ orderId: writerAssignments.orderId, unread: count() })
          .from(writerMessages)
          .innerJoin(
            writerAssignments,
            eq(writerAssignments.id, writerMessages.assignmentId),
          )
          .where(
            and(
              eq(writerMessages.sender, "writer"),
              eq(writerMessages.channel, "team"),
              isNull(writerMessages.readAt),
              isNull(writerAssignments.releasedAt),
            ),
          )
          .groupBy(writerAssignments.orderId)
          .limit(30),
      ]);
    return {
      writers: accounts.rows,
      extensions: extensions.map(({ orderId, at, ...item }) => ({
        ...item,
        code: orderCode(orderId),
        at: at.toISOString(),
      })),
      submissions: submissions.map(({ orderId, at, ...item }) => ({
        ...item,
        code: orderCode(orderId),
        at: at.toISOString(),
      })),
      applications: applications.map(({ orderId, applicants }) => ({
        code: orderCode(orderId),
        applicants,
      })),
      messages: messages.map(({ orderId, unread }) => ({
        code: orderCode(orderId),
        unread,
      })),
    };
  });

export const changeWriterStatus = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z.object({ writerId: z.uuid(), status: z.enum(["active", "blocked"]) }),
  )
  .handler(async ({ data }) => {
    const [updated] = await getDb()
      .update(writerProfiles)
      .set({ status: data.status })
      .where(
        and(
          eq(writerProfiles.userId, data.writerId),
          sql`exists (select 1 from auth.users a where a.id::text = ${writerProfiles.userId}
        and a.deleted_at is null and a.raw_app_meta_data->'roles' ? 'writer'
        and not (a.raw_app_meta_data->'roles' ? 'admin')
        and (${data.status} = 'blocked' or (a.email_confirmed_at is not null and (a.banned_until is null or a.banned_until <= now()))))`,
        ),
      )
      .returning();
    if (!updated)
      throw new Error(
        "Choose a writer with a confirmed email address to activate.",
      );
    return { status: updated.status };
  });
