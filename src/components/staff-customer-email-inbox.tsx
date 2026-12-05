import { useCallback, useRef, useState, type FormEvent } from "react";
import { Mail, RefreshCw, Send } from "lucide-react";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  getStaffCustomerEmailThread,
  listStaffCustomerEmailThreads,
  replyToStaffCustomerEmail,
} from "@/lib/customer-email-inbox.functions";
import { customerEmailReplyLimit } from "@/lib/order-email";
import { useInboxData } from "@/lib/use-inbox-data";
import { cn } from "@/lib/utils";

type EmailThread = Awaited<
  ReturnType<typeof listStaffCustomerEmailThreads>
>["threads"][number];

export function StaffCustomerEmailInbox() {
  const [search, setSearch] = useState("");
  const [code, setCode] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const load = useCallback(
    () => listStaffCustomerEmailThreads({ data: { code } }),
    [code],
  );
  const { data, error, refresh } = useInboxData(load, 60_000);
  const thread = data?.threads.find((item) => item.id === selected);

  return (
    <section aria-labelledby="staff-email-heading" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="staff-email-heading"
            className="font-sans text-2xl font-semibold"
          >
            Customer email replies
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Read conversations started from Email customer on an order.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={refresh}>
          <RefreshCw /> Refresh
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Couldn’t load the email inbox.
        </p>
      )}
      {!data && !error && (
        <p role="status" className="text-sm">
          Loading email threads…
        </p>
      )}
      {data && !data.connected && (
        <div role="status" className="rounded-xl border bg-card p-4">
          <h3 className="font-sans text-base font-semibold">
            Gmail reply access is required
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Connect inbox access in the existing SpeedyEssays Gmail sender, then
            refresh here.
          </p>
        </div>
      )}
      {data?.connected && (
        <div className="grid gap-4 lg:grid-cols-[minmax(16rem,21rem)_minmax(0,1fr)]">
          <div className="rounded-xl border bg-card">
            <form
              className="space-y-2 border-b p-3"
              onSubmit={(event) => {
                event.preventDefault();
                setSelected(null);
                setCode(search.trim());
                refresh();
              }}
            >
              <Label htmlFor="email-order-code">Find by order number</Label>
              <div className="flex gap-2">
                <Input
                  id="email-order-code"
                  value={search}
                  placeholder="SE-48001"
                  maxLength={20}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <Button type="submit" variant="secondary" size="sm">
                  Find
                </Button>
              </div>
            </form>
            {data.threads.length === 0 && (
              <p className="p-4 text-sm text-muted-foreground">
                {code
                  ? "No tracked emails for this order."
                  : "Order emails sent through the connected inbox will appear here."}
              </p>
            )}
            <ul
              aria-label="Email conversations"
              className="max-h-[35rem] divide-y overflow-auto"
            >
              {data.threads.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={item.id === selected}
                    onClick={() => setSelected(item.id)}
                    className={cn(
                      "block w-full space-y-1 px-3 py-3 text-left outline-offset-[-2px] hover:bg-muted/60 focus-visible:outline-2",
                      item.id === selected && "bg-muted",
                    )}
                  >
                    <span className="block text-xs font-semibold text-muted-foreground">
                      {item.code}
                    </span>
                    <span className="block break-words text-sm font-semibold">
                      {item.subject}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      <LocalTime at={item.at} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {thread ? (
            <CustomerEmailConversation
              key={thread.id}
              thread={thread}
              onSent={refresh}
            />
          ) : (
            <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
              <Mail aria-hidden="true" className="size-6" />
              Select an email thread to see its replies.
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function CustomerEmailConversation({
  thread,
  onSent,
}: {
  thread: EmailThread;
  onSent: () => void;
}) {
  const load = useCallback(
    () => getStaffCustomerEmailThread({ data: { id: thread.id } }),
    [thread.id],
  );
  const { data: messages, error, refresh } = useInboxData(load, 30_000);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);
  const request = useRef<{ body: string; id: string } | null>(null);
  const hasReply = messages?.some((message) => message.from === "customer");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!text || busy || !hasReply) return;
    if (request.current?.body !== text)
      request.current = { body: text, id: crypto.randomUUID() };
    setBusy(true);
    setProblem("");
    setSent(false);
    try {
      await replyToStaffCustomerEmail({
        data: { id: thread.id, requestId: request.current.id, body: text },
      });
      request.current = null;
      setBody("");
      setSent(true);
      refresh();
      onSent();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t send your reply.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="min-w-0 rounded-xl border bg-card">
      <header className="space-y-1 border-b p-4">
        <h3 className="break-words font-sans text-lg font-semibold">
          {thread.subject}
        </h3>
        <p className="break-all text-sm text-muted-foreground">
          {thread.recipient}
        </p>
      </header>
      <div className="space-y-3 p-4">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            Couldn’t load this conversation. Retrying…
          </p>
        )}
        {!messages && !error && (
          <p role="status" className="text-sm">
            Loading conversation…
          </p>
        )}
        <ol
          className="max-h-[30rem] space-y-3 overflow-auto"
          aria-label="Email messages"
        >
          {messages?.map((message) => (
            <li
              key={message.id}
              className={cn(
                "rounded-lg border p-3 text-sm",
                message.from === "support" && "bg-muted/50",
              )}
            >
              <div className="flex flex-wrap justify-between gap-2">
                <strong>
                  {message.from === "customer"
                    ? "Customer"
                    : "SpeedyEssays Support"}
                </strong>
                <LocalTime at={message.at} />
              </div>
              <p className="mt-2 wrap-anywhere whitespace-pre-wrap leading-relaxed">
                {message.text || "No message text."}
              </p>
            </li>
          ))}
        </ol>
        {messages && !hasReply && (
          <p className="text-sm text-muted-foreground">
            Waiting for the customer’s reply.
          </p>
        )}
        {hasReply && (
          <form
            className="space-y-3 border-t pt-4"
            onSubmit={(event) => void send(event)}
          >
            <Label htmlFor="customer-email-reply">Reply to customer</Label>
            <Textarea
              id="customer-email-reply"
              value={body}
              disabled={busy}
              maxLength={customerEmailReplyLimit}
              rows={4}
              onChange={(event) => setBody(event.target.value)}
            />
            <Button type="submit" disabled={busy || !body.trim()}>
              <Send aria-hidden="true" />{" "}
              {busy ? "Sending…" : "Send email reply"}
            </Button>
            {sent && (
              <p role="status" className="text-sm font-medium">
                Reply sent.
              </p>
            )}
            {problem && (
              <p role="alert" className="text-sm text-destructive">
                {problem}
              </p>
            )}
          </form>
        )}
      </div>
    </article>
  );
}
