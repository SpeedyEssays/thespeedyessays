import {
  useCallback,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import { Link, useRouter } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Clock3,
  FileCheck2,
  MessageSquare,
  RotateCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { LocalTime } from "@/components/local-time";
import { StaffOrderWorkspace } from "@/components/staff-order-workspace";
import type { StaffWriterSection } from "@/components/staff-writer-order";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { hasOpenDeadline, isDeadlinePast } from "@/lib/order-deadline";
import type { AdminOrderView } from "@/lib/orders";
import { listStaffWriterActivity } from "@/lib/staff-writer-activity.functions";
import { useInboxData } from "@/lib/use-inbox-data";
import { useOrderClock } from "@/lib/use-portal-clock";

type Query = Parameters<typeof listStaffWriterActivity>[0]["data"];
type ActivityOrder = Awaited<
  ReturnType<typeof listStaffWriterActivity>
>["rows"][number];
type Selection = {
  selectedCode?: string;
  selectedOrder: AdminOrderView | null;
  selectedSection?: StaffWriterSection;
  replyNotice?: string;
  onRead: () => void;
};

const filters = [
  ["all", "All orders"],
  ["review", "Needs review"],
  ["messages", "Unread messages"],
  ["extensions", "Extensions"],
  ["unassigned", "Unassigned"],
] as const satisfies ReadonlyArray<[Query["filter"], string]>;

export function StaffWriterActivity(selection: Selection) {
  const [filter, setFilter] = useState<Query["filter"]>("all");
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState("");
  const [page, setPage] = useState(1);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOrder(query.trim());
    setFilter("all");
    setPage(1);
  }

  return (
    <section
      className="overflow-hidden rounded-xl border bg-card"
      aria-labelledby="writer-activity"
    >
      <div className="space-y-4 border-b bg-secondary/25 p-4 sm:px-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 id="writer-activity" className="font-sans text-lg font-semibold">
            Order activity
          </h3>
          <form
            onSubmit={search}
            className="flex w-full flex-wrap items-end gap-2 sm:w-auto"
          >
            <label className="grid flex-1 gap-1 text-sm font-medium">
              Order number
              <Input
                type="search"
                placeholder="SE-48013"
                maxLength={20}
                value={query}
                className="bg-card sm:w-36"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <Button type="submit" variant="outline" size="sm" className="h-9">
              <Search /> Find order
            </Button>
            {order && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9"
                onClick={() => {
                  setQuery("");
                  setOrder("");
                  setPage(1);
                }}
              >
                Clear search
              </Button>
            )}
          </form>
        </div>
        <div
          role="group"
          aria-label="Filter order activity"
          className="flex flex-wrap gap-1.5"
        >
          {filters.map(([value, label]) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={filter === value ? "default" : "outline"}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setPage(1);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <ActivityRows
        key={`${filter}:${order}:${page}`}
        filter={filter}
        order={order}
        page={page}
        onPage={setPage}
        {...selection}
      />
    </section>
  );
}

function orderStatus(item: ActivityOrder) {
  if (item.status === "completed") return "Delivered to customer";
  if (item.status === "approved") return "Approved by customer";
  if (item.status === "cancelled") return "Cancelled";
  if (!item.decision) return "Unassigned";
  if (item.decision === "offered") return "Awaiting confirmation";
  if (item.status === "revision") return "In revision";
  if (item.status === "draft-ready") return "Draft ready";
  return "In progress";
}

function ActivityRows({
  filter,
  order,
  page,
  onPage,
  selectedCode,
  selectedOrder,
  selectedSection,
  replyNotice,
  onRead,
}: Query & Selection & { onPage: (page: number) => void }) {
  const router = useRouter();
  const now = useOrderClock();
  const trigger = useRef<HTMLAnchorElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const load = useCallback(
    () => listStaffWriterActivity({ data: { filter, order, page } }),
    [filter, order, page],
  );
  const { data, error, refresh, refreshing } = useInboxData(load, 15_000);
  const actionLink = {
    to: "/admin" as const,
    resetScroll: false,
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      trigger.current = event.currentTarget;
    },
  };

  function refreshMessages() {
    refresh();
    onRead();
  }

  return (
    <>
      {data?.rows.length ? (
        <Table
          aria-label="WritersWave order activity"
          className="min-w-[47rem]"
          containerProps={{
            role: "region",
            "aria-label": "Order activity table",
            tabIndex: 0,
          }}
        >
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead scope="col" className="w-[30%] pl-4">
                Order
              </TableHead>
              <TableHead scope="col" className="w-[20%]">
                Writer
              </TableHead>
              <TableHead scope="col" className="w-[20%]">
                Status
              </TableHead>
              <TableHead scope="col">Attention</TableHead>
              <TableHead scope="col" className="pr-4 text-right">
                Action
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.rows.map((item) => {
              const search = { tab: "writers", order: item.code } as const;
              const deadlineOpen =
                hasOpenDeadline(item.status) && item.review !== "final";
              const overdue =
                now !== null &&
                deadlineOpen &&
                item.deadline &&
                isDeadlinePast(item.deadline, now);
              const delivered =
                item.status === "completed" || item.status === "approved";
              return (
                <TableRow
                  key={item.code}
                  className={
                    item.review === "final" ? "bg-amber-50/55" : undefined
                  }
                >
                  <th
                    scope="row"
                    className="py-3 pr-2 pl-4 text-left align-top font-normal whitespace-normal"
                  >
                    <span className="block font-semibold tabular-nums">
                      {item.code}
                    </span>
                    <span
                      className="line-clamp-2 wrap-anywhere"
                      title={item.topic}
                    >
                      {item.topic}
                    </span>
                    <LocalTime
                      at={item.updatedAt}
                      className="mt-1 block text-xs text-muted-foreground"
                    />
                  </th>
                  <TableCell className="py-3 align-top whitespace-normal">
                    {item.writer ? (
                      <>
                        <p className="font-medium wrap-anywhere">
                          {item.writer}
                        </p>
                        {item.deadline && deadlineOpen && (
                          <p
                            className={`mt-1 text-xs ${overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}
                          >
                            {overdue ? "Overdue" : "Due"}{" "}
                            <LocalTime at={item.deadline} />
                          </p>
                        )}
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="py-3 align-top">
                    {item.review === "final" ? (
                      <Badge
                        asChild
                        variant="outline"
                        className="border-amber-300 bg-amber-100 font-semibold text-amber-950 hover:bg-amber-200"
                      >
                        <Link
                          {...actionLink}
                          search={{ ...search, writerSection: "submissions" }}
                          aria-label={`Review final submission for ${item.code}, awaiting Support approval`}
                        >
                          <FileCheck2 /> Awaiting Support approval
                        </Link>
                      </Badge>
                    ) : (
                      <Badge
                        variant={delivered ? "outline" : "secondary"}
                        className={
                          delivered
                            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                            : undefined
                        }
                      >
                        {orderStatus(item)}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="py-3 align-top">
                    <div className="flex flex-wrap gap-1.5">
                      {item.unread > 0 && (
                        <Badge
                          asChild
                          variant="outline"
                          className="border-indigo-200 bg-indigo-50 text-indigo-900 hover:bg-indigo-100"
                        >
                          <Link
                            {...actionLink}
                            search={{ ...search, writerSection: "messages" }}
                            aria-label={`Read ${item.unread} unread writer ${item.unread === 1 ? "message" : "messages"} for ${item.code}`}
                          >
                            <MessageSquare /> {item.unread} unread
                          </Link>
                        </Badge>
                      )}
                      {item.extension && (
                        <Badge
                          asChild
                          variant="outline"
                          className="border-amber-200 text-amber-900 hover:bg-amber-50"
                        >
                          <Link
                            {...actionLink}
                            search={{ ...search, writerSection: "extensions" }}
                            aria-label={`Review extension request for ${item.code}`}
                          >
                            <Clock3 /> Extension requested
                          </Link>
                        </Badge>
                      )}
                      {item.review === "draft" && (
                        <Badge asChild variant="outline">
                          <Link
                            {...actionLink}
                            search={{ ...search, writerSection: "submissions" }}
                            aria-label={`Review draft for ${item.code}`}
                          >
                            <FileCheck2 /> Draft to review
                          </Link>
                        </Badge>
                      )}
                      {item.applicants > 0 && (
                        <Badge asChild variant="secondary">
                          <Link
                            {...actionLink}
                            search={search}
                            aria-label={`Review ${item.applicants} ${item.applicants === 1 ? "applicant" : "applicants"} for ${item.code}`}
                          >
                            {item.applicants} applied
                          </Link>
                        </Badge>
                      )}
                      {!item.unread &&
                        !item.extension &&
                        !item.review &&
                        !item.applicants && (
                          <span className="text-muted-foreground">—</span>
                        )}
                    </div>
                  </TableCell>
                  <TableCell className="py-3 pr-4 text-right align-top">
                    <Button asChild variant="outline" size="sm">
                      <Link
                        {...actionLink}
                        search={search}
                        aria-label={`Manage order ${item.code}`}
                      >
                        Manage <ArrowUpRight />
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <p
          role="status"
          className="p-8 text-center text-sm text-muted-foreground"
        >
          {error
            ? "Order activity couldn’t load. Try refreshing."
            : data
              ? "No orders match your selection."
              : "Loading order activity…"}
        </p>
      )}
      {error && Boolean(data?.rows.length) && (
        <p role="alert" className="border-t px-4 py-2 text-sm text-destructive">
          Order activity couldn’t refresh. Showing the latest results available.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
        <Button
          ref={refreshButton}
          type="button"
          size="sm"
          variant="ghost"
          onClick={refresh}
          disabled={refreshing}
        >
          <RotateCw /> {refreshing ? "Refreshing…" : "Refresh"}
        </Button>
        <nav
          aria-label="Order activity pages"
          className="flex items-center gap-2"
        >
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page === 1}
            onClick={() => onPage(page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">
            Page {page}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!data?.hasNext}
            onClick={() => onPage(page + 1)}
          >
            Next
          </Button>
        </nav>
      </div>
      <Sheet
        open={Boolean(selectedCode)}
        onOpenChange={(open) => {
          if (open) return;
          refresh();
          void router.navigate({
            to: "/admin",
            search: { tab: "writers" },
            replace: true,
            resetScroll: false,
          });
        }}
      >
        <SheetContent
          className="w-full gap-0 sm:max-w-[min(100vw,84rem)]"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (trigger.current?.isConnected
              ? trigger.current
              : refreshButton.current
            )?.focus();
          }}
        >
          <SheetHeader className="shrink-0 border-b bg-card pr-12">
            <SheetTitle>Order {selectedOrder?.code ?? selectedCode}</SheetTitle>
            <SheetDescription>
              {selectedOrder?.title ?? "No order matches that number."}
            </SheetDescription>
          </SheetHeader>
          {selectedOrder && (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-secondary/25 p-3 sm:p-5">
              <StaffOrderWorkspace
                key={selectedOrder.code}
                order={selectedOrder}
                now={now}
                writerSection={selectedSection}
                writerUnread={
                  data?.rows.find((item) => item.code === selectedOrder.code)
                    ?.unread
                }
                replyNotice={replyNotice}
                onRead={refreshMessages}
                onSaved={async (message) => {
                  await router.invalidate();
                  refreshMessages();
                  toast.success(message);
                }}
              />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
