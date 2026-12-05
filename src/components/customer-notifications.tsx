import { useCallback, useId, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck, ChevronLeft, ChevronRight } from "lucide-react";

import { LocalTime } from "@/components/local-time";
import { OrderPayment } from "@/components/order-payment";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  listMyNotifications,
  markNotificationsRead,
} from "@/lib/notifications.functions";
import {
  notificationFilterLabels,
  notificationLabels,
  type NotificationFilter,
} from "@/lib/portal-notifications";
import { formatUSD } from "@/lib/pricing";
import { useInboxData } from "@/lib/use-inbox-data";
import { cn } from "@/lib/utils";

type Entry = Awaited<ReturnType<typeof listMyNotifications>>["entries"][number];

export function CustomerNotifications({
  unread,
  onRead,
}: {
  unread: number;
  onRead: () => void;
}) {
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);

  const filterId = useId();
  const load = useCallback(
    () => listMyNotifications({ data: { page, filter, unreadOnly } }),
    [page, filter, unreadOnly],
  );
  const { data, error, refresh } = useInboxData(load, 15_000);
  const [selected, setSelected] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);
  const [markError, setMarkError] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const filterControl = useRef<HTMLSelectElement>(null);
  const current =
    data?.page === page &&
    data.filter === filter &&
    data.unreadOnly === unreadOnly
      ? data
      : null;

  async function markRead(id?: string) {
    setBusy(true);
    setMarkError(false);
    try {
      await markNotificationsRead({ data: { id } });
      refresh();
      onRead();
      if (unreadOnly) {
        if (!id) setPage(0);
        else if (page > 0 && current?.entries.length === 1)
          setPage((value) => Math.max(0, value - 1));
      }
    } catch {
      setMarkError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="overflow-hidden rounded-2xl border bg-card"
      aria-labelledby="customer-notifications"
    >
      <header className="flex items-center gap-3 border-b bg-secondary/70 p-4 sm:p-6">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
          <Bell className="size-5" aria-hidden="true" />
        </div>
        <div>
          <h2
            id="customer-notifications"
            className="text-xl font-semibold sm:text-2xl"
          >
            Notifications &amp; offers
          </h2>
          <p className="text-sm text-muted-foreground">
            Order updates and offers from your support team.
          </p>
        </div>
      </header>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-end gap-2 sm:gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={filterId}>Category</Label>
            <select
              ref={filterControl}
              id={filterId}
              value={filter}
              onChange={(event) => {
                setFilter(event.currentTarget.value as NotificationFilter);
                setPage(0);
              }}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm"
            >
              {Object.entries(notificationFilterLabels).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ),
              )}
            </select>
          </div>
          <Button
            type="button"
            size="sm"
            variant={unreadOnly ? "secondary" : "outline"}
            aria-pressed={unreadOnly}
            aria-label={unread > 0 ? `Unread (${unread})` : "Unread"}
            onClick={() => {
              setUnreadOnly(!unreadOnly);
              setPage(0);
            }}
          >
            Unread
            {unread > 0 && <span className="tabular-nums"> ({unread})</span>}
          </Button>
          {(unread > 0 || current?.entries.some((entry) => !entry.readAt)) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="sm:ml-auto"
              disabled={busy}
              onClick={() => void markRead()}
            >
              <CheckCheck /> Mark all as read
            </Button>
          )}
        </div>
        {error && (
          <p role="status" className="text-sm text-destructive">
            Updates couldn’t load. Retrying…
          </p>
        )}
        {markError && (
          <p role="alert" className="text-sm text-destructive">
            Couldn’t mark notifications as read. Try again.
          </p>
        )}
        {!current && !error && (
          <p role="status" className="py-4 text-sm text-muted-foreground">
            Loading notifications…
          </p>
        )}
        {current && current.entries.length === 0 && (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {unreadOnly
              ? "No unread notifications here."
              : filter === "all" && page === 0
                ? "You’re all caught up. New updates will appear here."
                : "No notifications on this page."}
          </p>
        )}
        {current && current.entries.length > 0 && (
          <div className="rounded-xl border">
            <Table className="table-fixed">
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead scope="col">Notification</TableHead>
                  <TableHead scope="col" className="hidden w-36 sm:table-cell">
                    Category
                  </TableHead>
                  <TableHead scope="col" className="hidden w-40 sm:table-cell">
                    Received
                  </TableHead>
                  <TableHead scope="col" className="w-9">
                    <span className="sr-only">Open</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {current.entries.map((entry) => (
                  <TableRow
                    key={entry.id}
                    className={cn(!entry.readAt && "bg-secondary/45")}
                  >
                    <TableCell className="min-w-0 whitespace-normal">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={
                          entry.readAt
                            ? entry.title
                            : `Unread notification ${entry.title}`
                        }
                        className="flex w-full items-center gap-2 rounded-sm text-left font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                        onClick={(event) => {
                          opener.current = event.currentTarget;
                          setSelected(entry);
                          if (!entry.readAt && !busy) void markRead(entry.id);
                        }}
                      >
                        {!entry.readAt && (
                          <span
                            aria-hidden="true"
                            className="size-2 shrink-0 rounded-full bg-primary"
                          />
                        )}
                        <span className="truncate">{entry.title}</span>
                      </button>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground sm:hidden">
                        {notificationLabels[entry.kind]} ·{" "}
                        <LocalTime at={entry.createdAt} />
                      </p>
                      {entry.orderCode && (
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {entry.orderCode}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Badge
                        variant={
                          entry.kind === "offer" || entry.kind === "price-offer"
                            ? "secondary"
                            : "outline"
                        }
                      >
                        {notificationLabels[entry.kind]}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">
                      <LocalTime at={entry.createdAt} />
                    </TableCell>
                    <TableCell>
                      <ChevronRight
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {(page > 0 || current?.hasMore) && (
          <nav
            className="flex flex-wrap items-center justify-between gap-2"
            aria-label="Notification pages"
          >
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft /> Previous
            </Button>
            <span className="text-sm text-muted-foreground" aria-live="polite">
              Page {page + 1}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!current?.hasMore}
              onClick={() => setPage(page + 1)}
            >
              Next <ChevronRight />
            </Button>
          </nav>
        )}
        <Dialog
          open={!!selected}
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        >
          {selected && (
            <DialogContent
              className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                if (opener.current?.isConnected) opener.current.focus();
                else filterControl.current?.focus();
              }}
            >
              <NotificationDetails
                entry={
                  current?.entries.find(({ id }) => id === selected.id) ??
                  selected
                }
              />
              {markError && selected && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void markRead(selected.id)}
                >
                  Retry marking as read
                </Button>
              )}
            </DialogContent>
          )}
        </Dialog>
      </div>
    </section>
  );
}

function NotificationDetails({ entry }: { entry: Entry }) {
  return (
    <>
      <DialogHeader className="pr-6 text-left">
        <DialogDescription>
          {notificationLabels[entry.kind]} · <LocalTime at={entry.createdAt} />
        </DialogDescription>
        <DialogTitle className="wrap-anywhere">{entry.title}</DialogTitle>
      </DialogHeader>
      <div className="space-y-3 text-sm">
        {entry.senderName && (
          <p className="break-words text-muted-foreground">
            From {entry.senderName} Support
          </p>
        )}
        {entry.payment && (
          <p className="wrap-anywhere font-medium">{entry.payment.topic}</p>
        )}
        <p className="wrap-anywhere whitespace-pre-wrap">
          {entry.kind === "payment-reminder" && !entry.payment
            ? "This order is no longer available."
            : entry.body}
        </p>
        {entry.payment && (
          <p className="font-semibold">
            {entry.payment.paid
              ? "Payment confirmed"
              : entry.payment.payable
                ? "Amount due"
                : "Order cancelled"}
            {" · "}
            {formatUSD(entry.payment.amount)} USD
          </p>
        )}
        {entry.payment?.payable && entry.orderCode && (
          <OrderPayment code={entry.orderCode} />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {entry.kind === "wallet-credit" && (
            <Button variant="outline" size="sm" asChild>
              <Link to="/dashboard" search={{ tab: "wallet" }}>
                View wallet
              </Link>
            </Button>
          )}
          {entry.orderCode && (
            <Button variant="outline" size="sm" asChild>
              <Link to="/dashboard" search={{ order: entry.orderCode }}>
                View {entry.orderCode}
              </Link>
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
