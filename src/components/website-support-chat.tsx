import { useCallback, useState } from "react";
import { ChatThread } from "@/components/chat-thread";
import { EndChat } from "@/components/end-chat";
import { Button } from "@/components/ui/button";
import { chatPayload, type ChatAttachmentDraft } from "@/lib/chat-message";
import {
  endVisitorChat,
  markVisitorChatRead,
  readVisitorChat,
  sendVisitorChat,
} from "@/lib/chat.functions";
import { useInboxData } from "@/lib/use-inbox-data";

export const supportGreeting = "Hi there, how can we help you?";

export function useWebsiteSupportChat() {
  return useInboxData(readVisitorChat, 6000);
}

export function SupportChatPanel({
  inbox,
  onRead,
  canAttach = false,
  active = true,
}: {
  inbox: ReturnType<typeof useWebsiteSupportChat>;
  onRead?: () => void;
  canAttach?: boolean;
  active?: boolean;
}) {
  const { data, error, refresh } = inbox;
  const [endedId, setEndedId] = useState<string | null>(null);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const dismissed = !!dismissedId && data?.id === dismissedId;
  const id = dismissed ? null : data?.id;
  const closed = !!id && (!!data?.closedAt || endedId === id);
  const messages = dismissed ? [] : (data?.messages ?? null);
  const waiting =
    !closed &&
    messages?.reduce(
      (unanswered, message) =>
        message.sender === "agent" ? false : message.viaAva || unanswered,
      false,
    );

  const send = useCallback(
    (body: string, attachment?: ChatAttachmentDraft) =>
      sendVisitorChat({
        data: chatPayload(id ? { id, body } : { body }, attachment),
      }),
    [id],
  );
  const markRead = useCallback(
    (through: number) =>
      markVisitorChatRead({ data: { through, id: id ?? undefined } }),
    [id],
  );

  return (
    <div className="space-y-2">
      {waiting && (
        <p
          role="status"
          className="rounded-lg border border-success/25 bg-success/10 p-2.5 text-sm"
        >
          Ava sent your question to Support. Their reply will appear here.
        </p>
      )}
      <ChatThread
        key={id ?? "new"}
        feed={{ messages, refresh, error }}
        send={send}
        canAttach={canAttach}
        markRead={markRead}
        onRead={onRead}
        ownSender="visitor"
        otherLabel="Support"
        typingTarget={active && id ? { scope: "website", id } : undefined}
        emptyText={supportGreeting}
        replyNotice={
          closed
            ? "This conversation has ended."
            : data
              ? undefined
              : "Connecting to Support…"
        }
      />
      {id && !closed && (
        <div className="flex justify-end">
          <EndChat
            onEnd={async () => {
              await endVisitorChat({ data: { id } });
              setEndedId(id);
              refresh();
              onRead?.();
            }}
          />
        </div>
      )}
      {id && closed && (
        <Button
          size="sm"
          variant="outline"
          type="button"
          onClick={() => setDismissedId(id)}
        >
          Start a new chat
        </Button>
      )}
    </div>
  );
}
