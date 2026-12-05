import { useCallback, useState } from "react";
import { MessageSquare } from "lucide-react";
import { ChatThread } from "@/components/chat-thread";
import { UnreadBadge } from "@/components/chat-indicators";
import { Button } from "@/components/ui/button";
import {
  getCustomerWriterChat,
  getWriterThread,
  markWriterThreadRead,
  removeWriterSupportReply,
  sendWriterMessage,
} from "@/lib/writers.functions";
import { useInboxData } from "@/lib/use-inbox-data";
import type { ChatAttachmentDraft } from "@/lib/chat-message";
import { uploadWriterChatAttachment } from "@/lib/writer-file-upload";
import type { WriterChannel } from "@/lib/writers";

export function WriterChat({
  assignmentId,
  channel,
  sender,
  writable = true,
  filesVisible = true,
  readOnlyNotice,
  markReadOnOpen,
  onRead,
}: {
  assignmentId: string;
  channel: WriterChannel;
  sender: "writer" | "staff" | "client";
  writable?: boolean;
  filesVisible?: boolean;
  readOnlyNotice?: string;
  markReadOnOpen?: boolean;
  onRead?: () => void;
}) {
  const load = useCallback(
    () => getWriterThread({ data: { assignmentId, channel } }),
    [assignmentId, channel],
  );
  const canAttach =
    sender === "writer" && channel === "team" && writable && filesVisible;
  const send = useCallback(
    async (body: string, draft?: ChatAttachmentDraft) => {
      const attachment = canAttach
        ? await uploadWriterChatAttachment(draft)
        : undefined;
      return sendWriterMessage({
        data: { assignmentId, channel, body, attachment },
      });
    },
    [assignmentId, channel, canAttach],
  );
  const markRead = useCallback(
    (through: number) =>
      markWriterThreadRead({ data: { assignmentId, channel, through } }),
    [assignmentId, channel],
  );
  const watching = sender === "staff" && channel === "client";

  return (
    <ChatThread
      key={assignmentId + ":" + channel + ":" + filesVisible}
      load={load}
      send={send}
      ownSender={sender}
      canAttach={canAttach}
      writerAttachments={canAttach}
      writerConversation={channel === "team"}
      removeReply={
        sender === "staff" && channel === "team"
          ? (messageId) =>
              removeWriterSupportReply({ data: { assignmentId, messageId } })
          : undefined
      }
      otherLabel={
        sender === "writer"
          ? channel === "team"
            ? "Support"
            : "Customer"
          : "Writer"
      }
      senderLabels={
        watching ? { writer: "Writer", client: "Customer" } : undefined
      }
      emptyText="No messages yet."
      replyNotice={
        writable
          ? undefined
          : watching
            ? "Staff can review this conversation."
            : (readOnlyNotice ?? "This conversation is read-only.")
      }
      markRead={watching ? undefined : markRead}
      markReadOnOpen={markReadOnOpen}
      onRead={onRead}
    />
  );
}

export function CustomerWriterChat({ code }: { code: string }) {
  const load = useCallback(
    () => getCustomerWriterChat({ data: { code } }),
    [code],
  );
  const { data, refresh } = useInboxData(load, 12_000);
  const [open, setOpen] = useState(false);
  if (!data) return null;
  return (
    <section
      aria-label="Writer messages"
      className="space-y-3 rounded-xl border bg-card p-4"
    >
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MessageSquare /> {open ? "Hide writer messages" : "Writer messages"}
        <UnreadBadge count={data.unread} />
      </Button>
      {open && (
        <WriterChat
          assignmentId={data.assignmentId}
          channel="client"
          sender="client"
          writable={data.writable}
          onRead={refresh}
        />
      )}
    </section>
  );
}
