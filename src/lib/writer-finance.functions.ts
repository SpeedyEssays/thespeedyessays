import { createServerFn } from "@tanstack/react-start";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  writerAssignments,
  writerFinanceEntries,
  writerPayoutAccounts,
  writerPayoutRequests,
  writerProfiles,
} from "../../db/schema";
import { requireAdmin, requireWriter } from "./identity.functions";
import { orderCode } from "./orders";
import {
  minimumWriterPayout,
  writerFineCap,
  writerFineRules,
  writerPayoutSchedule,
  type WriterFineRule,
} from "./writer-finance";
import { writerBalance } from "./writer-finance.server";
import {
  ensureActiveWriter,
  readOrderByCode,
  type WriterDb,
} from "./writers.server";

const requestInput = z.object({ id: z.uuid() });
const orderInput = z.object({ code: z.string().trim().min(1).max(20) });
const centsInput = z.number().int().positive().max(2147483647);
const reasonInput = z.string().trim().min(5).max(1000);
const fineRules = Object.keys(writerFineRules) as WriterFineRule[];

const requestFields = {
  id: writerPayoutRequests.id,
  amountCents: writerPayoutRequests.amountCents,
  openingCents: writerPayoutRequests.openingCents,
  remainingCents: writerPayoutRequests.remainingCents,
  method: writerPayoutRequests.method,
  requestedAt: writerPayoutRequests.requestedAt,
  expectedOn: writerPayoutRequests.expectedOn,
  status: writerPayoutRequests.status,
  reviewedAt: writerPayoutRequests.reviewedAt,
  resolution: writerPayoutRequests.resolution,
};

const entryFields = {
  id: writerFinanceEntries.id,
  orderId: writerFinanceEntries.orderId,
  cents: writerFinanceEntries.cents,
  kind: writerFinanceEntries.kind,
  reason: writerFinanceEntries.reason,
  createdAt: writerFinanceEntries.createdAt,
};

function describeRequest<
  T extends Pick<
    typeof writerPayoutRequests.$inferSelect,
    "requestedAt" | "reviewedAt"
  >,
>(row: T) {
  return {
    ...row,
    requestedAt: row.requestedAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}

function describeEntry<
  T extends Pick<
    typeof writerFinanceEntries.$inferSelect,
    "orderId" | "createdAt" | "kind" | "reason"
  >,
>(row: T) {
  return {
    ...row,
    reason: row.kind === "earning" ? "Order approved by customer" : row.reason,
    code: orderCode(row.orderId),
    createdAt: row.createdAt.toISOString(),
  };
}

async function lockWriterFinances(
  db: WriterDb,
  writerId: string,
  active = false,
) {
  const [profile] = await db
    .select({ status: writerProfiles.status })
    .from(writerProfiles)
    .where(eq(writerProfiles.userId, writerId))
    .for("update");
  if (!profile) throw new Error("This writer account is unavailable.");
  if (active && profile.status !== "active")
    throw new Error("Your writer account is unavailable.");
}

export const getWriterFinancialOverview = createServerFn({ method: "GET" })
  .middleware([requireWriter])
  .handler(({ context }) =>
    getDb().transaction(async (tx) => {
      const writerId = context.user.id;
      await ensureActiveWriter(tx, writerId, true);
      const [balance, entries, payoutAccount, history] = await Promise.all([
        writerBalance(tx, writerId),
        tx
          .select(entryFields)
          .from(writerFinanceEntries)
          .where(
            and(
              eq(writerFinanceEntries.writerId, writerId),
              isNull(writerFinanceEntries.statementId),
            ),
          )
          .orderBy(
            desc(writerFinanceEntries.createdAt),
            desc(writerFinanceEntries.id),
          ),
        tx
          .select({ method: writerPayoutAccounts.method })
          .from(writerPayoutAccounts)
          .where(
            and(
              eq(writerPayoutAccounts.writerId, writerId),
              isNotNull(writerPayoutAccounts.confirmedAt),
            ),
          ),
        tx
          .select(requestFields)
          .from(writerPayoutRequests)
          .where(eq(writerPayoutRequests.writerId, writerId))
          .orderBy(
            desc(writerPayoutRequests.requestedAt),
            desc(writerPayoutRequests.id),
          ),
      ]);
      return {
        balance,
        openingCents:
          balance - entries.reduce((sum, entry) => sum + entry.cents, 0),
        current: entries.map(describeEntry),
        confirmedMethod: payoutAccount[0]?.method ?? null,
        history: history.map(describeRequest),
        schedule: writerPayoutSchedule(),
      };
    }),
  );

export const getWriterPayoutStatement = createServerFn({ method: "GET" })
  .middleware([requireWriter])
  .validator(requestInput)
  .handler(async ({ data, context }) => {
    const db = getDb();
    const writerId = context.user.id;
    await ensureActiveWriter(db, writerId);
    const [statement] = await db
      .select({ id: writerPayoutRequests.id })
      .from(writerPayoutRequests)
      .where(
        and(
          eq(writerPayoutRequests.id, data.id),
          eq(writerPayoutRequests.writerId, writerId),
        ),
      );
    if (!statement) throw new Error("This statement is unavailable.");
    const entries = await db
      .select(entryFields)
      .from(writerFinanceEntries)
      .where(
        and(
          eq(writerFinanceEntries.statementId, statement.id),
          eq(writerFinanceEntries.writerId, writerId),
        ),
      )
      .orderBy(
        asc(writerFinanceEntries.createdAt),
        asc(writerFinanceEntries.id),
      );
    return entries.map(describeEntry);
  });

export const requestWriterPayment = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(
    requestInput.extend({ amountCents: centsInput.min(minimumWriterPayout) }),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const writerId = context.user.id;
      await lockWriterFinances(tx, writerId, true);
      const [existing] = await tx
        .select({
          writerId: writerPayoutRequests.writerId,
          amountCents: writerPayoutRequests.amountCents,
          expectedOn: writerPayoutRequests.expectedOn,
        })
        .from(writerPayoutRequests)
        .where(eq(writerPayoutRequests.id, data.id));
      if (existing) {
        if (
          existing.writerId !== writerId ||
          existing.amountCents !== data.amountCents
        )
          throw new Error(
            "This request has already been used. Refresh the page.",
          );
        return { expectedOn: existing.expectedOn };
      }

      const now = new Date();
      const schedule = writerPayoutSchedule(now);
      if (!schedule.open)
        throw new Error(
          "Payment requests open on the 4th and 18th of each month.",
        );
      const [account] = await tx
        .select({
          method: writerPayoutAccounts.method,
          email: writerPayoutAccounts.email,
        })
        .from(writerPayoutAccounts)
        .where(
          and(
            eq(writerPayoutAccounts.writerId, writerId),
            isNotNull(writerPayoutAccounts.confirmedAt),
          ),
        )
        .for("share");
      if (!account)
        throw new Error("Ask Support to confirm your payout account first.");
      const balance = await writerBalance(tx, writerId);
      if (data.amountCents > balance)
        throw new Error("That amount is above your available balance.");
      const [current] = await tx
        .select({
          cents: sql<number>`coalesce(sum(${writerFinanceEntries.cents}), 0)::float8`,
        })
        .from(writerFinanceEntries)
        .where(
          and(
            eq(writerFinanceEntries.writerId, writerId),
            isNull(writerFinanceEntries.statementId),
          ),
        );
      await tx.insert(writerPayoutRequests).values({
        id: data.id,
        writerId,
        amountCents: data.amountCents,
        ...account,
        requestedAt: now,
        openingCents: balance - current.cents,
        remainingCents: balance - data.amountCents,
        expectedOn: schedule.expectedOn,
      });
      await tx
        .update(writerFinanceEntries)
        .set({ statementId: data.id })
        .where(
          and(
            eq(writerFinanceEntries.writerId, writerId),
            isNull(writerFinanceEntries.statementId),
          ),
        );
      return { expectedOn: schedule.expectedOn };
    }),
  );

export const listWriterPaymentRequests = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const requests = await getDb()
      .select({
        ...requestFields,
        writer: writerProfiles.name,
        writerNumber: writerProfiles.writerNumber,
        email: writerPayoutRequests.email,
      })
      .from(writerPayoutRequests)
      .innerJoin(
        writerProfiles,
        eq(writerProfiles.userId, writerPayoutRequests.writerId),
      )
      .orderBy(
        sql`${writerPayoutRequests.status} <> 'requested'`,
        desc(writerPayoutRequests.requestedAt),
      );
    return requests.map(describeRequest);
  });

export const reviewWriterPaymentRequest = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    requestInput.extend({
      status: z.enum(["sent", "declined"]),
      resolution: reasonInput,
    }),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const [request] = await tx
        .select({ writerId: writerPayoutRequests.writerId })
        .from(writerPayoutRequests)
        .where(eq(writerPayoutRequests.id, data.id));
      if (!request) throw new Error("Payment request not found.");
      await lockWriterFinances(tx, request.writerId);
      const [updated] = await tx
        .update(writerPayoutRequests)
        .set({
          status: data.status,
          resolution: data.resolution,
          reviewedAt: new Date(),
          reviewedBy: context.user.id,
        })
        .where(
          and(
            eq(writerPayoutRequests.id, data.id),
            eq(writerPayoutRequests.status, "requested"),
          ),
        )
        .returning({ id: writerPayoutRequests.id });
      if (!updated) {
        const [current] = await tx
          .select({
            status: writerPayoutRequests.status,
            resolution: writerPayoutRequests.resolution,
          })
          .from(writerPayoutRequests)
          .where(eq(writerPayoutRequests.id, data.id));
        if (
          current?.status !== data.status ||
          current.resolution !== data.resolution
        )
          throw new Error("This payment request was already reviewed.");
      }
    }),
  );

export const getWriterOrderFinancials = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(orderInput)
  .handler(async ({ data }) => {
    const db = getDb();
    const order = await readOrderByCode(db, data.code);
    const [assignments, entries] = await Promise.all([
      db
        .select({
          id: writerAssignments.id,
          name: writerProfiles.name,
          writerId: writerAssignments.writerId,
          writerNumber: writerProfiles.writerNumber,
          price: sql<number>`${writerAssignments.feeCents}::double precision + ${writerAssignments.feeIncreaseCents}`,
        })
        .from(writerAssignments)
        .innerJoin(
          writerProfiles,
          eq(writerProfiles.userId, writerAssignments.writerId),
        )
        .where(
          and(
            eq(writerAssignments.orderId, order.id),
            eq(writerAssignments.decision, "accepted"),
          ),
        )
        .orderBy(desc(writerAssignments.assignedAt)),
      db
        .select({
          ...entryFields,
          writerId: writerFinanceEntries.writerId,
          writer: writerProfiles.name,
          reversesId: writerFinanceEntries.reversesId,
        })
        .from(writerFinanceEntries)
        .innerJoin(
          writerProfiles,
          eq(writerProfiles.userId, writerFinanceEntries.writerId),
        )
        .where(eq(writerFinanceEntries.orderId, order.id))
        .orderBy(
          desc(writerFinanceEntries.createdAt),
          desc(writerFinanceEntries.id),
        ),
    ]);
    const charged = new Map<string, number>();
    for (const entry of entries) {
      if (entry.kind === "fine" || entry.kind === "fine-reversal")
        charged.set(
          entry.writerId,
          (charged.get(entry.writerId) ?? 0) - entry.cents,
        );
    }
    const writers = [
      ...new Map(
        assignments.reverse().map((item) => [item.writerId, item]),
      ).values(),
    ]
      .reverse()
      .map((item) => ({ ...item, charged: charged.get(item.writerId) ?? 0 }));
    return {
      writers,
      entries: entries.map(describeEntry),
      refundedCents: order.refundedCents,
    };
  });

const adjustmentInput = orderInput.extend({
  id: z.uuid(),
  assignmentId: z.uuid(),
  amountCents: centsInput,
  reason: reasonInput,
});

export const addWriterOrderAdjustment = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z.discriminatedUnion("kind", [
      adjustmentInput.extend({
        kind: z.literal("fine"),
        rule: z.enum(fineRules),
      }),
      adjustmentInput.extend({ kind: z.literal("bonus") }),
    ]),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const order = await readOrderByCode(tx, data.code, true);
      const [assignment] = await tx
        .select({
          id: writerAssignments.id,
          writerId: writerAssignments.writerId,
          price: sql<number>`${writerAssignments.feeCents}::double precision + ${writerAssignments.feeIncreaseCents}`,
        })
        .from(writerAssignments)
        .where(
          and(
            eq(writerAssignments.id, data.assignmentId),
            eq(writerAssignments.orderId, order.id),
            eq(writerAssignments.decision, "accepted"),
          ),
        );
      if (!assignment)
        throw new Error("Choose a writer who accepted this order.");
      await lockWriterFinances(tx, assignment.writerId);
      const cents = data.kind === "fine" ? -data.amountCents : data.amountCents;
      const reason =
        data.kind === "fine"
          ? writerFineRules[data.rule].label + " · " + data.reason
          : data.reason;
      const existing = await tx
        .select()
        .from(writerFinanceEntries)
        .where(eq(writerFinanceEntries.id, data.id));
      if (existing.length) {
        const [entry] = existing;
        if (
          entry.orderId === order.id &&
          entry.assignmentId === assignment.id &&
          entry.cents === cents &&
          entry.kind === data.kind &&
          entry.reason === reason &&
          entry.createdBy === context.user.id
        )
          return;
        throw new Error("This adjustment reference has already been used.");
      }
      if (data.kind === "fine") {
        const [prior] = await tx
          .select({
            cents: sql<number>`coalesce(-sum(${writerFinanceEntries.cents}), 0)::float8`,
          })
          .from(writerFinanceEntries)
          .where(
            and(
              eq(writerFinanceEntries.orderId, order.id),
              eq(writerFinanceEntries.writerId, assignment.writerId),
              sql`${writerFinanceEntries.kind} in ('fine', 'fine-reversal')`,
            ),
          );
        const max = Math.min(
          writerFineCap(data.rule, assignment.price, order.refundedCents),
          assignment.price - prior.cents,
        );
        if (data.amountCents > max)
          throw new Error(
            "That fine exceeds the limit for this order and reason.",
          );
      }
      await tx.insert(writerFinanceEntries).values({
        id: data.id,
        writerId: assignment.writerId,
        assignmentId: assignment.id,
        orderId: order.id,
        kind: data.kind,
        cents,
        reason,
        createdBy: context.user.id,
      });
    }),
  );

export const reverseWriterOrderFine = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(orderInput.extend({ fineId: z.uuid(), reason: reasonInput }))
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const order = await readOrderByCode(tx, data.code, true);
      const [fine] = await tx
        .select()
        .from(writerFinanceEntries)
        .where(
          and(
            eq(writerFinanceEntries.id, data.fineId),
            eq(writerFinanceEntries.orderId, order.id),
            eq(writerFinanceEntries.kind, "fine"),
          ),
        );
      if (!fine) throw new Error("This fine is unavailable.");
      await lockWriterFinances(tx, fine.writerId);
      await tx
        .insert(writerFinanceEntries)
        .values({
          writerId: fine.writerId,
          orderId: order.id,
          assignmentId: fine.assignmentId,
          kind: "fine-reversal",
          cents: -fine.cents,
          reason: data.reason,
          reversesId: fine.id,
          createdBy: context.user.id,
        })
        .onConflictDoNothing({ target: writerFinanceEntries.reversesId });
    }),
  );
