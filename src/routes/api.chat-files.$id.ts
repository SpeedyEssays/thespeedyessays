import { createFileRoute } from "@tanstack/react-router";
import { getCookie } from "@tanstack/react-start/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../../db";
import {
  chatConversations,
  chatMessages,
  orderMessages,
  orders,
} from "../../db/schema";
import { streamOrderFile } from "@/lib/files.server";
import { readPortalSession, supportChatCookie } from "@/lib/session.server";

function missingFile() {
  return new Response("File not found.", {
    status: 404,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function serveChatFile(reference: string) {
  const match = /^(order|website)-([1-9]\d*)$/.exec(reference);
  if (!match || Number(match[2]) > 2147483647) return missingFile();
  const id = Number(match[2]);
  const { user, problem } = await readPortalSession();
  if (problem) return missingFile();
  const db = getDb();
  let file: { key: string | null; name: string | null } | undefined;
  if (match[1] === "order") {
    if (!user) return missingFile();
    const [record] = await db
      .select({
        key: orderMessages.attachmentKey,
        name: orderMessages.attachmentName,
      })
      .from(orderMessages)
      .innerJoin(orders, eq(orders.id, orderMessages.orderId))
      .where(
        and(
          eq(orderMessages.id, id),
          isNull(orderMessages.removedAt),
          user.isAdmin ? undefined : eq(orders.userId, user.id),
        ),
      );
    file = record;
  } else {
    const [record] = await db
      .select({
        key: chatMessages.attachmentKey,
        name: chatMessages.attachmentName,
        owner: chatConversations.userId,
        token: chatConversations.visitorToken,
      })
      .from(chatMessages)
      .innerJoin(
        chatConversations,
        eq(chatConversations.id, chatMessages.conversationId),
      )
      .where(and(eq(chatMessages.id, id), isNull(chatMessages.removedAt)));
    if (
      record &&
      (user?.isAdmin ||
        (record.owner !== null
          ? record.owner === user?.id
          : record.token === getCookie(supportChatCookie)))
    )
      file = record;
  }
  if (!file?.key || !file.name) return missingFile();
  const stream = await streamOrderFile(file.key);
  if (!stream) return missingFile();
  const filename = encodeURIComponent(file.name).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16)}`,
  );
  return new Response(stream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const Route = createFileRoute("/api/chat-files/$id")({
  server: { handlers: { GET: ({ params }) => serveChatFile(params.id) } },
});
