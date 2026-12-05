import { createServerFn } from "@tanstack/react-start";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  customerNotifications,
  customerProfiles,
  orders,
} from "../../db/schema";
import {
  findCustomerAccount,
  readCustomerProfile,
  searchCustomerAccounts,
} from "./customers.server";
import { requireAdmin, requireCustomer } from "./identity.functions";
import { canCheckout, orderCode, statusMeta, type OrderStatus } from "./orders";
import { useSupabase } from "./supabase-config";
import { walletBalance } from "./wallet.server";

const customerId = z.string().min(1).max(128);

export const listStaffCustomers = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(z.object({ query: z.string().trim().max(200) }))
  .handler(({ data }) => searchCustomerAccounts(data.query));

export const getStaffCustomer = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(customerId)
  .handler(async ({ data }) => {
    const account = await findCustomerAccount(data);
    if (!account) throw new Error("Customer account not found.");
    return { ...account, ...(await readCustomerProfile(data)) };
  });

export const getMyDisplayName = createServerFn({ method: "GET" })
  .middleware([requireCustomer])
  .handler(
    async ({ context }) =>
      (await readCustomerProfile(context.user.id)).displayName,
  );

export const getStaffCustomerDashboard = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(customerId)
  .handler(async ({ data: id }) => {
    if (!(await findCustomerAccount(id)))
      throw new Error("Customer account not found.");
    const db = getDb();
    const [account, recentOrders, notifications, [unread], balanceCents] =
      await Promise.all([
        useSupabase
          ? db.execute<{
              joinedAt: string;
              lastSignInAt: string | null;
              emailConfirmed: boolean;
              blocked: boolean;
            }>(sql`
        select created_at::text as "joinedAt", last_sign_in_at::text as "lastSignInAt",
          email_confirmed_at is not null as "emailConfirmed",
          coalesce(banned_until > now(), false) as blocked
        from auth.users where id::text = ${id} and deleted_at is null
      `)
          : null,
        db
          .select({
            id: orders.id,
            topic: orders.topic,
            status: orders.status,
            priceCents: orders.priceCents,
            paidAt: orders.paidAt,
            placedAt: orders.createdAt,
          })
          .from(orders)
          .where(eq(orders.userId, id))
          .orderBy(desc(orders.id))
          .limit(8),
        db
          .select({
            id: customerNotifications.id,
            kind: customerNotifications.kind,
            title: customerNotifications.title,
            createdAt: customerNotifications.createdAt,
            readAt: customerNotifications.readAt,
          })
          .from(customerNotifications)
          .where(eq(customerNotifications.userId, id))
          .orderBy(
            desc(customerNotifications.createdAt),
            desc(customerNotifications.id),
          )
          .limit(6),
        db
          .select({ count: count() })
          .from(customerNotifications)
          .where(
            and(
              eq(customerNotifications.userId, id),
              isNull(customerNotifications.readAt),
            ),
          ),
        walletBalance(id),
      ]);
    const status = account?.rows[0];
    return {
      account: status
        ? {
            joinedAt: new Date(status.joinedAt).toISOString(),
            lastSignInAt: status.lastSignInAt
              ? new Date(status.lastSignInAt).toISOString()
              : null,
            emailConfirmed: status.emailConfirmed,
            blocked: status.blocked,
          }
        : null,
      balanceCents,
      recentOrders: recentOrders.map((order) => ({
        code: orderCode(order.id),
        topic: order.topic,
        status: statusMeta[order.status as OrderStatus]?.label ?? order.status,
        placedAt: order.placedAt.toISOString(),
        amount: order.priceCents / 100,
        payment: order.paidAt
          ? "Paid"
          : canCheckout(order)
            ? "Amount due"
            : "Unpaid",
      })),
      notifications: notifications.map(({ createdAt, readAt, ...item }) => ({
        ...item,
        createdAt: createdAt.toISOString(),
        unread: !readAt,
      })),
      unread: unread?.count ?? 0,
    };
  });

export const updateStaffCustomer = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z.object({
      id: customerId,
      displayName: z.string().trim().max(100),
      supportNotes: z.string().trim().max(5000),
      revision: z.number().int().nonnegative(),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!(await findCustomerAccount(data.id)))
      throw new Error("Customer account not found.");

    const values = {
      displayName: data.displayName || null,
      supportNotes: data.supportNotes,
      updatedBy: context.user.id,
      updatedAt: new Date(),
    };
    const db = getDb();
    const [saved] =
      data.revision === 0
        ? await db
            .insert(customerProfiles)
            .values({ userId: data.id, ...values })
            .onConflictDoNothing({ target: customerProfiles.userId })
            .returning()
        : await db
            .update(customerProfiles)
            .set({ ...values, revision: sql`${customerProfiles.revision} + 1` })
            .where(
              and(
                eq(customerProfiles.userId, data.id),
                eq(customerProfiles.revision, data.revision),
              ),
            )
            .returning();
    if (!saved)
      throw new Error("This profile changed. Refresh it and try again.");
    return { revision: saved.revision };
  });
