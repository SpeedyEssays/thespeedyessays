import { and, desc, eq, inArray, isNull, notExists, sql } from "drizzle-orm";
import { getDb } from "../../db";
import {
  orderFiles,
  orders,
  writerAssignments,
  writerExtensions,
  writerFiles,
  writerProfiles,
} from "../../db/schema";
import type { SessionUser } from "./session.server";
import { orderCode, orderIdFromCode } from "./orders";
import {
  assignedWriterDeadline,
  openWriterOrderStatuses,
  writerFeeCents,
  writerOrderTab,
  writerTurnaroundMs,
  type WriterChannel,
} from "./writers";

export type WriterDb = Pick<
  ReturnType<typeof getDb>,
  "select" | "insert" | "update" | "execute"
>;
export type WriterOrder = typeof orders.$inferSelect;
export type Assignment = typeof writerAssignments.$inferSelect;

export function customerDeadline(
  order: Pick<WriterOrder, "dueAt" | "agreedDueAt">,
) {
  return order.agreedDueAt ?? order.dueAt;
}

export function writableWriterOrder(status: string) {
  return openWriterOrderStatuses.includes(status);
}

export function availableWriterOrder(
  order: Pick<WriterOrder, "status" | "dueAt" | "agreedDueAt">,
  now: Date,
) {
  return writableWriterOrder(order.status) && customerDeadline(order) > now;
}

export async function getWriterProfile(userId: string) {
  const [profile] = await getDb()
    .select()
    .from(writerProfiles)
    .where(eq(writerProfiles.userId, userId));
  return profile ?? null;
}

export async function ensureActiveWriter(
  db: WriterDb,
  userId: string,
  lock = false,
) {
  const query = db
    .select()
    .from(writerProfiles)
    .where(eq(writerProfiles.userId, userId));
  const [profile] = lock ? await query.for("share") : await query;
  if (profile?.status === "blocked")
    throw new Error("Your WritersWave account is blocked.");
  if (profile?.status !== "active")
    throw new Error("Your writer account is awaiting staff approval.");
  return profile;
}

export function liveAssignmentTest(orderId: number | typeof orders.id) {
  return and(
    eq(writerAssignments.orderId, orderId),
    isNull(writerAssignments.releasedAt),
  );
}

export async function findLiveAssignment(db: WriterDb, orderId: number) {
  const [assignment] = await db
    .select()
    .from(writerAssignments)
    .where(liveAssignmentTest(orderId));
  return assignment ?? null;
}

export async function readOrderByCode(
  db: WriterDb,
  code: string,
  lock = false,
) {
  const id = orderIdFromCode(code);
  if (id === null) throw new Error("Order not found.");
  const query = db.select().from(orders).where(eq(orders.id, id));
  const [order] = lock ? await query.for("update") : await query;
  if (!order) throw new Error("Order not found.");
  return order;
}

export async function findWriterAssignment(
  db: WriterDb,
  id: string,
  lock = false,
) {
  const [key] = await db
    .select({ orderId: writerAssignments.orderId })
    .from(writerAssignments)
    .where(eq(writerAssignments.id, id));
  if (!key) throw new Error("Assignment not found.");
  const order = await readOrderByCode(db, orderCode(key.orderId), lock);
  const [assignment] = await db
    .select()
    .from(writerAssignments)
    .where(eq(writerAssignments.id, id));
  if (!assignment) throw new Error("Assignment not found.");
  return { order, assignment };
}

export async function requireWriterAssignment(
  db: WriterDb,
  writerId: string,
  id: string,
  write = false,
) {
  const record = await findWriterAssignment(db, id, write);
  if (record.assignment.writerId !== writerId || record.assignment.releasedAt)
    throw new Error("This assignment is unavailable.");
  await ensureActiveWriter(db, writerId, write);
  if (record.assignment.decision !== "accepted")
    throw new Error("Confirm this assignment before submitting work.");
  if (write && !writableWriterOrder(record.order.status))
    throw new Error("This assignment is closed to submissions.");
  return record;
}

export function marketOrderFilter(db: WriterDb, now: Date) {
  return and(
    inArray(orders.status, openWriterOrderStatuses),
    sql`coalesce(${orders.agreedDueAt}, ${orders.dueAt}) > ${now.toISOString()}::timestamptz`,
    notExists(
      db
        .select({ id: writerAssignments.id })
        .from(writerAssignments)
        .where(liveAssignmentTest(orders.id)),
    ),
  );
}

export const writerOrderSummaryFields = {
  id: orders.id,
  topic: orders.topic,
  subject: orders.subject,
  type: orders.type,
  status: orders.status,
  pages: orders.pages,
  wordCount: orders.wordCount,
  slideCount: orders.slideCount,
  dueAt: orders.dueAt,
  agreedDueAt: orders.agreedDueAt,
  priceCents: orders.priceCents,
};

export function writerOrderSummary(
  order: Pick<WriterOrder, keyof typeof writerOrderSummaryFields>,
  now: Date,
  assignment?: Assignment,
  submitted = false,
) {
  const offered = assignment?.decision === "offered";
  return {
    code: orderCode(order.id),
    topic: order.topic,
    subject: order.subject,
    type: order.type,
    pages: order.pages,
    wordCount: order.wordCount,
    slideCount: order.slideCount,
    feeCents: assignment?.feeCents ?? writerFeeCents(order.priceCents),
    turnaroundMs:
      assignment && !offered
        ? null
        : writerTurnaroundMs(customerDeadline(order), now),
    assignmentId: assignment?.id ?? null,
    stage: assignment
      ? writerOrderTab(
          order.status,
          Boolean(assignment.releasedAt),
          submitted,
          assignment.decision,
        )
      : null,
    writerDeadline: offered
      ? assignedWriterDeadline(customerDeadline(order), now).toISOString()
      : assignment
        ? new Date(
            Math.min(
              assignment.dueAt.getTime(),
              customerDeadline(order).getTime(),
            ),
          ).toISOString()
        : null,
    assignedAt: assignment?.assignedAt.toISOString() ?? null,
  };
}

export async function writerDocuments(db: WriterDb, assignmentId: string) {
  const files = await db
    .select({
      id: writerFiles.id,
      kind: writerFiles.kind,
      name: writerFiles.name,
      size: writerFiles.size,
      at: writerFiles.createdAt,
    })
    .from(writerFiles)
    .where(eq(writerFiles.assignmentId, assignmentId))
    .orderBy(desc(writerFiles.createdAt), desc(writerFiles.id));
  return files.map(({ at, ...file }) => ({ ...file, at: at.toISOString() }));
}

export async function writerExtensionRequests(
  db: WriterDb,
  assignmentId: string,
) {
  const rows = await db
    .select({
      id: writerExtensions.id,
      draftId: writerExtensions.draftId,
      draftName: writerFiles.name,
      dueAt: writerExtensions.requestedDueAt,
      reason: writerExtensions.reason,
      status: writerExtensions.status,
      at: writerExtensions.requestedAt,
    })
    .from(writerExtensions)
    .innerJoin(writerFiles, eq(writerFiles.id, writerExtensions.draftId))
    .where(eq(writerExtensions.assignmentId, assignmentId))
    .orderBy(desc(writerExtensions.requestedAt));
  return rows.map(({ dueAt, at, ...row }) => ({
    ...row,
    dueAt: dueAt.toISOString(),
    at: at.toISOString(),
  }));
}

export async function assignedWriterMaterials(orderId: number) {
  const rows = await getDb()
    .select({
      id: orderFiles.id,
      name: orderFiles.name,
      size: orderFiles.size,
    })
    .from(orderFiles)
    .where(
      and(
        eq(orderFiles.orderId, orderId),
        eq(orderFiles.kind, "brief"),
        isNull(orderFiles.removedAt),
      ),
    )
    .orderBy(desc(orderFiles.createdAt));
  return rows;
}

export async function writerMayReadMaterial(userId: string, orderId: number) {
  const [row] = await getDb()
    .select({ id: writerAssignments.id })
    .from(writerAssignments)
    .innerJoin(
      writerProfiles,
      eq(writerProfiles.userId, writerAssignments.writerId),
    )
    .where(
      and(
        liveAssignmentTest(orderId),
        eq(writerAssignments.writerId, userId),
        eq(writerProfiles.status, "active"),
      ),
    );
  return Boolean(row);
}

export async function writerThreadAccess(
  db: WriterDb,
  user: SessionUser,
  id: string,
  channel: WriterChannel,
  lock = false,
) {
  const { order, assignment } = await findWriterAssignment(db, id, lock);
  const live = !assignment.releasedAt && order.status !== "cancelled";
  const accepted = assignment.decision === "accepted";
  if (
    user.isWriter &&
    !user.isAdmin &&
    assignment.writerId === user.id &&
    live &&
    (channel === "team" || accepted)
  ) {
    await ensureActiveWriter(db, user.id, lock);
    return { sender: "writer" as const, writable: true, readReceipt: true };
  }
  if (user.isAdmin && !user.isWriter)
    return {
      sender: "staff" as const,
      writable: channel === "team" && live,
      readReceipt: channel === "team",
    };
  if (
    !user.isWriter &&
    !user.isAdmin &&
    order.userId === user.id &&
    channel === "client" &&
    accepted
  ) {
    const [writer] = await db
      .select({ status: writerProfiles.status })
      .from(writerProfiles)
      .where(eq(writerProfiles.userId, assignment.writerId));
    return {
      sender: "client" as const,
      writable: live && writer?.status === "active",
      readReceipt: true,
    };
  }
  throw new Error("This conversation is unavailable.");
}
