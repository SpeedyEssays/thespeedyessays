import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  customerNotifications,
  orderEditRequests,
  orderMessages,
  orders,
} from "../../db/schema";
import {
  requireAdmin,
  requireCustomer,
  requireUser,
} from "./identity.functions";
import { findAccessibleOrder } from "./order-records";
import { orderLanguageIds } from "./order-requirements";
import { orderIdFromCode } from "./orders";

const orderInput = z.object({ code: z.string().max(20) });

export const getOrderEditRequest = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(orderInput)
  .handler(async ({ data, context }) => {
    const order = await findAccessibleOrder(data.code, context.user);
    if (!order) throw new Error("Order not found.");
    const [request] = await getDb()
      .select({
        id: orderEditRequests.id,
        state: orderEditRequests.state,
        note: orderEditRequests.note,
      })
      .from(orderEditRequests)
      .where(eq(orderEditRequests.orderId, order.id))
      .orderBy(desc(orderEditRequests.requestedAt), desc(orderEditRequests.id))
      .limit(1);
    return request ?? null;
  });

export const requestOrderEdit = createServerFn({ method: "POST" })
  .middleware([requireCustomer])
  .validator(orderInput.extend({ note: z.string().trim().max(2000) }))
  .handler(async ({ data, context }) => {
    const id = orderIdFromCode(data.code);
    if (!id) throw new Error("Order not found.");
    await getDb().transaction(async (tx) => {
      const [order] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.id, id), eq(orders.userId, context.user.id)))
        .for("update");
      if (!order) throw new Error("Order not found.");
      const [open] = await tx
        .select({ id: orderEditRequests.id })
        .from(orderEditRequests)
        .where(
          and(
            eq(orderEditRequests.orderId, id),
            inArray(orderEditRequests.state, ["pending", "granted"]),
          ),
        );
      if (open) return;
      await tx
        .insert(orderEditRequests)
        .values({ orderId: id, note: data.note });
      await tx.insert(orderMessages).values({
        orderId: id,
        sender: "client",
        body: `Requested permission to update this order.${data.note ? `\n\n${data.note}` : ""}`,
      });
    });
    return { ok: true };
  });

export const reviewOrderEdit = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    orderInput.extend({
      requestId: z.uuid(),
      decision: z.enum(["grant", "decline", "revoke"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const id = orderIdFromCode(data.code);
    if (!id) throw new Error("Order not found.");
    await getDb().transaction(async (tx) => {
      const [order] = await tx
        .select({ userId: orders.userId })
        .from(orders)
        .where(eq(orders.id, id))
        .for("update");
      if (!order) throw new Error("Order not found.");
      const granted = data.decision === "grant";
      const [request] = await tx
        .update(orderEditRequests)
        .set({
          state: granted ? "granted" : "declined",
          reviewedBy: context.user.id,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(orderEditRequests.id, data.requestId),
            eq(orderEditRequests.orderId, id),
            eq(
              orderEditRequests.state,
              data.decision === "revoke" ? "granted" : "pending",
            ),
          ),
        )
        .returning({ id: orderEditRequests.id });
      if (!request)
        throw new Error(
          "This request has already changed. Refresh the order and try again.",
        );

      const body = granted
        ? "Support approved your request to update this order. Open the order and select Edit order details."
        : data.decision === "revoke"
          ? "Support closed edit access for this order."
          : "Support declined your request to edit this order. You can discuss changes in Messages.";
      await tx.insert(customerNotifications).values({
        userId: order.userId,
        orderId: id,
        kind: "notice",
        title: granted
          ? `${data.code} is open for editing`
          : `Order update request · ${data.code}`,
        body,
        senderName: context.user.supportName,
      });
      await tx.insert(orderMessages).values({
        orderId: id,
        sender: "support",
        supportName: context.user.supportName,
        supportUserId: context.user.id,
        body,
      });
    });
    return { ok: true };
  });

export const saveCustomerOrderEdit = createServerFn({ method: "POST" })
  .middleware([requireCustomer])
  .validator(
    orderInput
      .extend({
        requestId: z.uuid(),
        revision: z.number().int().nonnegative(),
        topic: z.string().trim().min(4).max(300),
        subject: z.string().trim().min(1).max(80),
        style: z.string().trim().min(1).max(80),
        sources: z.number().int().min(0).max(100),
        language: z.enum(orderLanguageIds).nullable(),
        instructions: z.string().trim().max(20000),
      })
      .strict(),
  )
  .handler(async ({ data, context }) => {
    const { code, requestId, revision, ...details } = data;
    const id = orderIdFromCode(code);
    if (!id) throw new Error("Order not found.");
    return getDb().transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, id), eq(orders.userId, context.user.id)))
        .for("update");
      if (!order) throw new Error("Order not found.");
      const selectedRequest = and(
        eq(orderEditRequests.id, requestId),
        eq(orderEditRequests.orderId, id),
      );
      const [request] = await tx
        .select({ state: orderEditRequests.state })
        .from(orderEditRequests)
        .where(selectedRequest);
      if (request?.state === "applied") return { changed: true };
      if (request?.state !== "granted")
        throw new Error("Support must open this order for editing first.");
      if (order.detailsRevision !== revision)
        throw new Error(
          "The order changed. Refresh it before saving your edits.",
        );
      const changed =
        details.topic !== order.topic ||
        details.subject !== order.subject ||
        details.style !== order.style ||
        details.sources !== order.sources ||
        details.language !== order.language ||
        details.instructions !== order.instructions;
      if (!changed) return { changed: false };

      await tx
        .update(orders)
        .set({
          ...details,
          detailsRevision: sql`${orders.detailsRevision} + 1`,
        })
        .where(eq(orders.id, id));
      await tx
        .update(orderEditRequests)
        .set({ state: "applied", appliedAt: new Date() })
        .where(selectedRequest);
      await tx.insert(orderMessages).values({
        orderId: id,
        sender: "client",
        body: "I updated the order details. Please check the latest brief in Overview.",
      });
      return { changed: true };
    });
  });
