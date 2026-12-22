import { type FormEvent, useCallback, useState } from "react";
import {
  ArrowLeft,
  Headphones,
  MessageSquare,
  Paperclip,
  Plus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ChatThread } from "@/components/chat-thread";
import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useInboxData } from "@/lib/use-inbox-data";
import type { ChatAttachmentDraft } from "@/lib/chat-message";
import { uploadWriterChatAttachment } from "@/lib/writer-file-upload";
import {
  checkWriterPrivateFile,
  writerChatFormats,
  writerFileAccept,
} from "@/lib/writer-private-files";
import {
  createWriterTicket,
  getWriterTicketThread,
  listWriterTickets,
  listWriterTicketsForStaff,
  markWriterTicketRead,
  openMyWriterManagerChat,
  removeWriterTicketReply,
  sendWriterTicketReply,
  setWriterTicketStatus,
} from "@/lib/writer-services.functions";
import {
  writerTicketCategories,
  writerTicketLabels,
  type WriterTicketCategory,
} from "@/lib/writers";
import { cn } from "@/lib/utils";

type Ticket = Awaited<ReturnType<typeof listWriterTickets>>[number];

function TicketThread({
  ticket,
  staff = false,
  onChange,
}: {
  ticket: Ticket;
  staff?: boolean;
  onChange: () => void;
}) {
  const id = ticket.id;
  const load = useCallback(() => getWriterTicketThread({ data: { id } }), [id]);
  const markRead = useCallback(
    (messageId: number) => markWriterTicketRead({ data: { id, messageId } }),
    [id],
  );

  return (
    <ChatThread
      load={load}
      send={async (body, draft) => {
        const attachment = staff
          ? undefined
          : await uploadWriterChatAttachment(draft);
        await sendWriterTicketReply({ data: { id, body, attachment } });
        onChange();
      }}
      markRead={markRead}
      onRead={onChange}
      removeReply={
        staff
          ? (messageId) => removeWriterTicketReply({ data: { id, messageId } })
          : undefined
      }
      ownSender={staff ? "staff" : "writer"}
      otherLabel={staff ? "Writer" : "Support"}
      emptyText="No messages yet."
      writerConversation
      canAttach={!staff && ticket.status === "open"}
      writerAttachments
      replyNotice={
        ticket.status === "resolved"
          ? "This ticket was resolved. Open a new ticket if you need more help."
          : undefined
      }
    />
  );
}

function TicketItem({
  ticket,
  selected,
  onClick,
  writer,
}: {
  ticket: Ticket;
  selected?: boolean;
  writer?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "w-full space-y-1 rounded-lg border p-3 text-left transition-colors hover:bg-muted/70",
        selected ? "border-primary/40 bg-muted" : "bg-card",
      )}
    >
      <span className="flex items-start justify-between gap-2 text-sm font-semibold">
        <span className="min-w-0 wrap-anywhere">{ticket.subject}</span>
        {ticket.unread > 0 && <Badge>{ticket.unread} unread</Badge>}
      </span>
      <span className="block wrap-anywhere text-xs text-muted-foreground">
        {writer && <>{writer} · </>}
        {writerTicketLabels[ticket.category]}
        {ticket.category !== "writer-manager" &&
          (ticket.status === "open" ? " · Open" : " · Resolved")}
      </span>
      <LocalTime
        className="block text-xs text-muted-foreground"
        at={ticket.updatedAt}
      />
    </button>
  );
}

const scopedTicketCopy = {
  "application-review": {
    subject: "Application review status",
    prompt: "Ask about the status or timing of your application review.",
    empty: "Ask Support about your application review. Replies appear here.",
  },
  "account-verification": {
    subject: "Help with account verification",
    prompt:
      "Ask about the verification request or the deadline. Use the verification form to submit documents.",
    empty: "Ask Support about your verification request. Replies appear here.",
  },
} as const;

export function WriterSupportWidget({
  open,
  onOpenChange,
  scope,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope?: keyof typeof scopedTicketCopy;
}) {
  const { data, error, refresh } = useInboxData(
    listWriterTickets,
    open ? 8_000 : 30_000,
    open || !scope,
  );
  const copy = scope ? scopedTicketCopy[scope] : undefined;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newTicket, setNewTicket] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attachment, setAttachment] = useState<ChatAttachmentDraft | null>(
    null,
  );
  const [problem, setProblem] = useState("");
  const selected = data?.find((item) => item.id === selectedId);
  const unread = data?.reduce((sum, item) => sum + item.unread, 0) ?? 0;
  const manager = data?.find((item) => item.category === "writer-manager");
  const tickets = data?.filter((item) => item.category !== "writer-manager");

  async function openManager() {
    if (manager) {
      setSelectedId(manager.id);
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      const ticket = await openMyWriterManagerChat();
      setSelectedId(ticket.id);
      refresh();
    } catch {
      setProblem("The Writer Manager chat couldn’t open. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setProblem("");
    try {
      const uploaded = await uploadWriterChatAttachment(
        attachment ?? undefined,
      );
      const ticket = await createWriterTicket({
        data: {
          category: scope ?? (fields.get("category") as WriterTicketCategory),
          subject: String(fields.get("subject") ?? ""),
          body: String(fields.get("body") ?? ""),
          attachment: uploaded,
        },
      });
      setSelectedId(ticket.id);
      setNewTicket(false);
      setAttachment(null);
      refresh();
      toast.success("Your ticket was sent to Support.");
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t open your ticket. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed right-3 bottom-3 z-40 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2 sm:right-6 sm:bottom-6">
      {open && (
        <section
          id="writer-support-panel"
          aria-label="Writer Support"
          className="max-h-[calc(100dvh-6rem)] w-[min(25rem,calc(100vw-1.5rem))] overflow-auto rounded-2xl border border-slate-200 bg-white shadow-xl"
        >
          <div className="flex items-center gap-2 bg-[#202c51] p-3 text-white">
            {(newTicket || selectedId) && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Back to Writer Support"
                className="hover:bg-white/15 hover:text-white"
                onClick={() => {
                  setNewTicket(false);
                  setSelectedId(null);
                }}
              >
                <ArrowLeft />
              </Button>
            )}
            <Headphones className="size-5" aria-hidden="true" />
            <h2 className="flex-1 font-sans text-base font-semibold">
              Writer Support
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close Writer Support"
              className="hover:bg-white/15 hover:text-white"
              onClick={() => onOpenChange(false)}
            >
              <X />
            </Button>
          </div>
          <div className="space-y-3 p-4">
            {error && (
              <p role="status" className="text-sm text-red-700">
                Tickets couldn’t load. Retrying…
              </p>
            )}
            {newTicket ? (
              <form className="space-y-3" onSubmit={submit}>
                <h3 className="font-sans font-semibold">New support ticket</h3>
                {scope ? (
                  <Badge variant="secondary">{writerTicketLabels[scope]}</Badge>
                ) : (
                  <label className="grid gap-1 text-sm font-medium">
                    Category
                    <select
                      name="category"
                      className="h-9 rounded-md border bg-white px-2"
                      defaultValue="other"
                    >
                      {writerTicketCategories
                        .filter(
                          (category) =>
                            category !== "application-review" &&
                            category !== "account-verification" &&
                            category !== "writer-manager",
                        )
                        .map((category) => (
                          <option key={category} value={category}>
                            {writerTicketLabels[category]}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <label className="grid gap-1 text-sm font-medium">
                  Subject
                  <Input
                    name="subject"
                    maxLength={100}
                    required
                    defaultValue={copy?.subject}
                    placeholder="What can we help with?"
                  />
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  Message
                  <Textarea
                    name="body"
                    placeholder={
                      copy?.prompt ??
                      "Include the order number if this is about an order."
                    }
                    required={!attachment}
                  />
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  <span className="flex items-center gap-1.5">
                    <Paperclip className="size-4" aria-hidden="true" />{" "}
                    Attachment (optional)
                  </span>
                  <Input
                    type="file"
                    accept={writerFileAccept(writerChatFormats)}
                    disabled={busy}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (
                        file &&
                        !checkWriterPrivateFile(file, writerChatFormats)
                      ) {
                        setProblem("Choose a supported file up to 20 MB.");
                        setAttachment(null);
                        event.target.value = "";
                        return;
                      }
                      setProblem("");
                      setAttachment(
                        file ? { file, id: crypto.randomUUID() } : null,
                      );
                    }}
                  />
                  <span className="text-xs font-normal text-slate-600">
                    Up to 20 MB. Shared with Support.
                  </span>
                </label>
                {problem && (
                  <p role="alert" className="text-sm text-red-700">
                    {problem}
                  </p>
                )}
                <Button
                  type="submit"
                  className="bg-indigo-700 text-white hover:bg-indigo-800"
                  disabled={busy}
                >
                  {busy ? "Sending…" : "Send ticket"}
                </Button>
              </form>
            ) : selected ? (
              <>
                <h3 className="wrap-anywhere font-sans font-semibold">
                  {selected.subject}
                </h3>
                <TicketThread
                  key={selected.id}
                  ticket={selected}
                  onChange={refresh}
                />
              </>
            ) : selectedId ? (
              <p role="status" className="text-sm">
                Loading ticket…
              </p>
            ) : (
              <>
                {!scope && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full justify-between"
                    disabled={busy}
                    onClick={() => void openManager()}
                  >
                    <span className="flex items-center gap-2">
                      <MessageSquare aria-hidden="true" /> Contact my Writer
                      Manager
                    </span>
                    {manager && manager.unread > 0 && (
                      <Badge>{manager.unread} unread</Badge>
                    )}
                  </Button>
                )}
                {problem && (
                  <p role="alert" className="text-sm text-red-700">
                    {problem}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-sans font-semibold">Your tickets</h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setProblem("");
                      setAttachment(null);
                      setNewTicket(true);
                    }}
                  >
                    <Plus /> New ticket
                  </Button>
                </div>
                {tickets?.length === 0 && (
                  <p className="text-sm text-slate-600">
                    {copy?.empty ??
                      "Open a ticket for payout, account, or order help. Replies appear here."}
                  </p>
                )}
                {!data && !error && (
                  <p role="status" className="text-sm">
                    Loading tickets…
                  </p>
                )}
                {tickets?.map((ticket) => (
                  <TicketItem
                    key={ticket.id}
                    ticket={ticket}
                    onClick={() => setSelectedId(ticket.id)}
                  />
                ))}
              </>
            )}
          </div>
        </section>
      )}
      {!scope && (
        <Button
          type="button"
          className="h-11 rounded-full bg-[#283877] px-4 text-white shadow-lg hover:bg-indigo-800"
          aria-expanded={open}
          aria-controls={open ? "writer-support-panel" : undefined}
          onClick={() => onOpenChange(!open)}
        >
          <MessageSquare /> Writer Support
          {unread > 0 && (
            <span
              className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-indigo-900"
              aria-label={unread + " unread replies"}
            >
              {unread}
            </span>
          )}
        </Button>
      )}
    </div>
  );
}

export function StaffWriterTickets({
  initialTicketId,
}: { initialTicketId?: string } = {}) {
  const { data, error, refresh } = useInboxData(
    listWriterTicketsForStaff,
    10_000,
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    initialTicketId ?? null,
  );
  const [filter, setFilter] = useState<"open" | "resolved" | "all" | "manager">(
    initialTicketId ? "manager" : "open",
  );
  const [busy, setBusy] = useState(false);
  const selected = data?.find((ticket) => ticket.id === selectedId);
  const tickets = data?.filter((ticket) =>
    filter === "manager"
      ? ticket.category === "writer-manager"
      : ticket.category !== "writer-manager" &&
        (filter === "all" || ticket.status === filter),
  );

  async function updateStatus(ticket: Ticket) {
    const status = ticket.status === "open" ? "resolved" : "open";
    setBusy(true);
    try {
      await setWriterTicketStatus({ data: { id: ticket.id, status } });
      refresh();
      toast.success(
        status === "resolved" ? "Ticket resolved." : "Ticket reopened.",
      );
    } catch {
      toast.error("Couldn’t update ticket status. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="grid items-start gap-4 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)]"
      aria-label="Writer support tickets"
    >
      <div className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-sans font-semibold">Writer support tickets</h3>
          <select
            aria-label="Conversation filter"
            className="rounded-md border bg-card px-2 py-1 text-sm"
            value={filter}
            onChange={(event) => setFilter(event.target.value as typeof filter)}
          >
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
            <option value="all">All tickets</option>
            <option value="manager">Writer Manager chats</option>
          </select>
        </div>
        {error && (
          <p role="status" className="text-sm text-destructive">
            Couldn’t load tickets. Retrying…
          </p>
        )}
        {!tickets && !error && (
          <p role="status" className="text-sm text-muted-foreground">
            Loading tickets…
          </p>
        )}
        {tickets?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No tickets in this view.
          </p>
        )}
        <div className="max-h-[34rem] space-y-2 overflow-y-auto">
          {tickets?.map((ticket) => (
            <TicketItem
              key={ticket.id}
              ticket={ticket}
              writer={ticket.writer}
              selected={selectedId === ticket.id}
              onClick={() => setSelectedId(ticket.id)}
            />
          ))}
        </div>
      </div>
      {selected && (
        <div className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="wrap-anywhere font-sans text-lg font-semibold">
                {selected.subject}
              </h3>
              <p className="wrap-anywhere text-sm text-muted-foreground">
                {selected.writer} · {writerTicketLabels[selected.category]}
              </p>
            </div>
            {selected.category !== "writer-manager" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void updateStatus(selected)}
              >
                {selected.status === "open"
                  ? "Resolve ticket"
                  : "Reopen ticket"}
              </Button>
            )}
          </div>
          <TicketThread
            key={selected.id}
            ticket={selected}
            staff
            onChange={refresh}
          />
        </div>
      )}
    </section>
  );
}
