import {
  and,
  desc,
  eq,
  inArray,
  isNull,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { getDb } from "../../db";
import {
  orderFiles,
  orders,
  writerAssignments,
  writerExtensions,
  writerFiles,
  writerMessages,
  writerProfiles,
  writerSupportFiles,
} from "../../db/schema";
import type { SessionUser } from "./session.server";
import {
  writerAccountBlocked,
  writerVerificationRequired,
} from "./portal-access";
import { supportNameInput } from "./support-name";
import { orderCode, orderIdFromCode } from "./orders";
import {
  greetWriter,
  openWriterOrderStatuses,
  writerCustomerChatOpen,
  writerFeeCents,
  writerOrderTab,
  writerOrderFilesVisible,
  writerTurnaroundMs,
  type WriterChannel,
  type WriterTier,
} from "./writers";

export type WriterDb = Pick<
  ReturnType<typeof getDb>,
  "select" | "selectDistinctOn" | "insert" | "update" | "execute"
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
  if (profile?.status === "blocked") throw new Error(writerAccountBlocked);
  if (profile?.status === "restricted")
    throw new Error(writerVerificationRequired);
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

export function marketOrderFilter(db: WriterDb) {
  return and(
    inArray(orders.status, openWriterOrderStatuses),
    notExists(
      db
        .select({ id: writerAssignments.id })
        .from(writerAssignments)
        .where(liveAssignmentTest(orders.id)),
    ),
  );
}

export function writerFinalSubmissionQuery(db: WriterDb) {
  return db
    .select({ id: writerFiles.id })
    .from(writerFiles)
    .where(
      and(
        eq(writerFiles.assignmentId, writerAssignments.id),
        eq(writerFiles.kind, "final"),
      ),
    );
}

export async function writerOrderWorkloads(db: WriterDb, writerIds: string[]) {
  if (writerIds.length === 0)
    return new Map<string, { inProgress: number; onRevision: number }>();
  const rows = await db
    .select({
      writerId: writerAssignments.writerId,
      inProgress: sql<number>`count(*) filter (where ${orders.status} <> 'revision'
        and ${notExists(writerFinalSubmissionQuery(db))})::int`,
      onRevision: sql<number>`count(*) filter (where ${orders.status} = 'revision')::int`,
    })
    .from(writerAssignments)
    .innerJoin(orders, eq(orders.id, writerAssignments.orderId))
    .where(
      and(
        inArray(writerAssignments.writerId, writerIds),
        isNull(writerAssignments.releasedAt),
        eq(writerAssignments.decision, "accepted"),
        inArray(orders.status, openWriterOrderStatuses),
      ),
    )
    .groupBy(writerAssignments.writerId);

  return new Map(rows.map(({ writerId, ...workload }) => [writerId, workload]));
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
  tier: WriterTier,
  assignment?: Assignment,
  submitted = false,
) {
  const deadline = customerDeadline(order);
  const writerDeadline = assignment?.dueAt ?? null;
  return {
    code: orderCode(order.id),
    topic: order.topic,
    subject: order.subject,
    type: order.type,
    pages: order.pages,
    wordCount: order.wordCount,
    slideCount: order.slideCount,
    feeCents: assignment
      ? assignment.feeCents + assignment.feeIncreaseCents
      : writerFeeCents(order.priceCents, tier),
    turnaroundMs: assignment ? null : writerTurnaroundMs(deadline, now),
    assignmentId: assignment?.id ?? null,
    stage: assignment
      ? writerOrderTab(
          order.status,
          Boolean(assignment.releasedAt),
          submitted,
          assignment.decision,
        )
      : null,
    writerDeadline: writerDeadline?.toISOString() ?? null,
    overdue:
      writableWriterOrder(order.status) && (writerDeadline ?? deadline) <= now,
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
      grantedDueAt: writerExtensions.grantedDueAt,
      reason: writerExtensions.reason,
      status: writerExtensions.status,
      at: writerExtensions.requestedAt,
    })
    .from(writerExtensions)
    .innerJoin(writerFiles, eq(writerFiles.id, writerExtensions.draftId))
    .where(eq(writerExtensions.assignmentId, assignmentId))
    .orderBy(desc(writerExtensions.requestedAt));
  return rows.map(({ dueAt, grantedDueAt, at, ...row }) => ({
    ...row,
    dueAt: dueAt.toISOString(),
    grantedDueAt: grantedDueAt?.toISOString() ?? null,
    at: at.toISOString(),
  }));
}

export async function writerSupportDocuments(
  db: WriterDb,
  orderId: number,
  assignmentId?: string,
) {
  const files = await db
    .select({
      id: writerSupportFiles.id,
      kind: writerSupportFiles.kind,
      name: writerSupportFiles.name,
      size: writerSupportFiles.size,
      at: writerSupportFiles.createdAt,
      writerName: writerProfiles.name,
    })
    .from(writerSupportFiles)
    .innerJoin(
      writerAssignments,
      eq(writerAssignments.id, writerSupportFiles.assignmentId),
    )
    .innerJoin(
      writerProfiles,
      eq(writerProfiles.userId, writerAssignments.writerId),
    )
    .where(
      and(
        eq(writerAssignments.orderId, orderId),
        assignmentId
          ? eq(writerSupportFiles.assignmentId, assignmentId)
          : undefined,
      ),
    )
    .orderBy(desc(writerSupportFiles.createdAt), desc(writerSupportFiles.id));
  return files.map(({ at, ...file }) => ({ ...file, at: at.toISOString() }));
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
    return {
      sender: "writer" as const,
      writable: channel === "team" || writerCustomerChatOpen(order.status),
      readReceipt: true,
      filesVisible: writerOrderFilesVisible(order.status),
    };
  }
  if (user.isAdmin && !user.isWriter)
    return {
      sender: "staff" as const,
      writable: channel === "team" && live,
      readReceipt: channel === "team",
      filesVisible: true,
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
      writable:
        live &&
        writer?.status === "active" &&
        writerCustomerChatOpen(order.status),
      readReceipt: true,
      filesVisible: false,
    };
  }
  throw new Error("This conversation is unavailable.");
}

export async function writerMessageNotifications(
  db: WriterDb,
  writerId: string,
) {
  const thread = [
    writerMessages.assignmentId,
    writerMessages.channel,
    writerMessages.assignmentNotice,
  ] as const;
  const rows = await db
    .selectDistinctOn([...thread], {
      id: writerMessages.id,
      assignmentId: writerMessages.assignmentId,
      orderId: writerAssignments.orderId,
      channel: writerMessages.channel,
      assignmentNotice: writerMessages.assignmentNotice,
      supportName: writerMessages.supportName,
      body: writerMessages.body,
      at: writerMessages.createdAt,
      unread: sql<number>`(count(*) filter (where ${writerMessages.readAt} is null)
        over (partition by ${writerMessages.assignmentId}, ${writerMessages.channel},
          ${writerMessages.assignmentNotice}))::integer`,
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
        isNull(writerMessages.removedAt),
        ne(orders.status, "cancelled"),
        ne(writerMessages.sender, "writer"),
        or(
          and(
            eq(writerMessages.assignmentNotice, true),
            eq(writerAssignments.decision, "offered"),
          ),
          and(
            eq(writerMessages.assignmentNotice, false),
            isNull(writerMessages.readAt),
          ),
        ),
      ),
    )
    .orderBy(...thread, desc(writerMessages.id));
  return rows
    .sort((a, b) => b.at.getTime() - a.at.getTime() || b.id - a.id)
    .map(({ orderId, at, supportName, ...row }) => ({
      code: orderCode(orderId),
      at: at.toISOString(),
      from:
        row.channel === "client"
          ? "Customer"
          : supportName
            ? supportName + " Support"
            : "Support",
      ...row,
    }));
}

export async function notifyWriterOfDelivery(
  db: WriterDb,
  orderId: number,
  deliveryVersion: number,
  staff: SessionUser,
) {
  const assignment = await findLiveAssignment(db, orderId);
  if (assignment?.decision !== "accepted") return;
  const name = supportNameInput.safeParse(
    staff.supportName ?? staff.name?.trim().split(/\s+/, 1)[0],
  );
  await db
    .insert(writerMessages)
    .values({
      assignmentId: assignment.id,
      channel: "team",
      sender: "staff",
      supportName: name.success ? name.data : null,
      deliveryVersion,
      body: greetWriter(
        "Your completed paper has been reviewed and sent to the customer. If the customer requests changes, the order will reopen for revision. If the work meets their expectations, they can approve it.\n\nThank you!",
      ),
    })
    .onConflictDoNothing();
}
