import { createServerFn } from "@tanstack/react-start";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { supportOrderEmailThreads } from "../../db/schema";
import { withoutCustomerGreeting } from "./customer-greeting";
import { accessGmailInbox, gmailResultStatus } from "./gmail-sender.server";
import { requireAdmin } from "./identity.functions";
import { customerEmailReplyLimit } from "./order-email";
import {
  orderEmailConfig,
  orderEmailRecipient,
  renderCustomerEmailReply,
} from "./order-email.server";
import { findAccessibleOrder } from "./order-records";
import { orderCode, orderIdFromCode } from "./orders";

const threadInput = z.object({ id: z.uuid() });

async function getEmailThread(id: string) {
  const [thread] = await getDb()
    .select()
    .from(supportOrderEmailThreads)
    .where(eq(supportOrderEmailThreads.id, id));
  if (!thread) throw new Error("This email thread is unavailable.");
  return thread;
}

export const listStaffCustomerEmailThreads = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(z.object({ code: z.string().trim().max(20) }))
  .handler(async ({ data }) => {
    const config = orderEmailConfig();
    if (!config) return { connected: false, threads: [] };
    const status = gmailResultStatus(
      await accessGmailInbox(config.sender, { action: "inbox-check" }),
    );
    const orderId = data.code ? orderIdFromCode(data.code) : undefined;
    if (orderId === null) return { connected: status === "ready", threads: [] };
    const threads = await getDb()
      .select({
        id: supportOrderEmailThreads.id,
        orderId: supportOrderEmailThreads.orderId,
        recipient: supportOrderEmailThreads.recipient,
        subject: supportOrderEmailThreads.subject,
        at: supportOrderEmailThreads.lastSentAt,
      })
      .from(supportOrderEmailThreads)
      .where(
        orderId === undefined
          ? undefined
          : eq(supportOrderEmailThreads.orderId, orderId),
      )
      .orderBy(
        desc(supportOrderEmailThreads.lastSentAt),
        desc(supportOrderEmailThreads.id),
      )
      .limit(50);
    return {
      connected: status === "ready",
      threads: threads.map(({ orderId, at, ...thread }) => ({
        ...thread,
        code: orderCode(orderId),
        at: at.toISOString(),
      })),
    };
  });

export const getStaffCustomerEmailThread = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(threadInput)
  .handler(async ({ data }) => {
    const config = orderEmailConfig();
    if (!config) throw new Error("The Gmail connection is unavailable.");
    const thread = await getEmailThread(data.id);
    const response = await accessGmailInbox(config.sender, {
      action: "inbox-thread",
      threadId: thread.senderThreadId,
      to: thread.recipient,
    });
    if (
      typeof response === "string" ||
      response.status !== "ready" ||
      !response.messages
    )
      throw new Error("Couldn’t load this Gmail conversation.");
    return response.messages;
  });

export const replyToStaffCustomerEmail = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    threadInput.extend({
      requestId: z.uuid(),
      body: z.string().trim().min(1).max(customerEmailReplyLimit),
    }),
  )
  .handler(async ({ data, context }) => {
    const note = withoutCustomerGreeting(data.body);
    if (!note) throw new Error("Enter a reply before sending.");
    const config = orderEmailConfig();
    if (!config) throw new Error("The Gmail connection is unavailable.");
    const thread = await getEmailThread(data.id);
    const code = orderCode(thread.orderId);
    const order = await findAccessibleOrder(code, context.user);
    const recipient = order ? await orderEmailRecipient(order) : null;
    if (
      !recipient ||
      recipient.toLowerCase() !== thread.recipient.toLowerCase()
    )
      throw new Error(
        "The customer’s verified email changed. Start a new email from the order.",
      );

    const result = gmailResultStatus(
      await accessGmailInbox(config.sender, {
        action: "inbox-reply",
        id: "order-reply:" + thread.id + ":" + data.requestId,
        threadId: thread.senderThreadId,
        to: thread.recipient,
        ...renderCustomerEmailReply(
          {
            code,
            note,
            supportName: context.user.supportName,
          },
          config.origin,
        ),
      }),
    );
    if (result === "queued") {
      await getDb()
        .update(supportOrderEmailThreads)
        .set({ lastSentAt: sql`clock_timestamp()` })
        .where(eq(supportOrderEmailThreads.id, thread.id));
      return;
    }
    if (result === "invalid")
      throw new Error("No customer reply is available in this thread.");
    if (result === "quota")
      throw new Error(
        "Gmail’s sending limit has been reached. Try again later.",
      );
    throw new Error(
      "Gmail couldn’t confirm the reply. Try again to check delivery.",
    );
  });
