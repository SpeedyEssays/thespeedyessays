import { useCallback, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ClipboardList,
  Clock3,
  FileText,
  MessageSquare,
  RotateCw,
  UserRoundCheck,
} from "lucide-react";
import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listStaffWriterActivity } from "@/lib/staff-writer-activity.functions";
import { useInboxData } from "@/lib/use-inbox-data";
import { writerFileLabels } from "@/lib/writers";

type Query = Parameters<typeof listStaffWriterActivity>[0]["data"];
const activityLabels = {
  all: "All activity",
  applicants: "Order applicants",
  assignment: "Assigned orders",
  extension: "Extension request",
  submission: "File submission",
  message: "Unread messages",
} as const;
const activityIcons = {
  applicants: ClipboardList,
  assignment: UserRoundCheck,
  extension: Clock3,
  submission: FileText,
  message: MessageSquare,
} as const;

export function StaffWriterActivity() {
  const [kind, setKind] = useState<Query["kind"]>("all");
  const [order, setOrder] = useState("");
  const [page, setPage] = useState(1);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOrder(
      String(new FormData(event.currentTarget).get("order") ?? "").trim(),
    );
    setPage(1);
  }

  return (
    <section
      className="overflow-hidden rounded-xl border bg-card"
      aria-labelledby="writer-activity"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b p-4">
        <h3 id="writer-activity" className="font-sans text-lg font-semibold">
          Order activity
        </h3>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-medium">
            Activity type
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={kind}
              onChange={(event) => {
                setKind(event.target.value as Query["kind"]);
                setPage(1);
              }}
            >
              {Object.entries(activityLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <form onSubmit={search} className="flex items-end gap-2">
            <label className="grid gap-1 text-sm font-medium">
              Order number
              <Input
                type="search"
                name="order"
                placeholder="SE-48013"
                maxLength={20}
                className="w-32"
              />
            </label>
            <Button type="submit" variant="outline">
              Find order
            </Button>
          </form>
        </div>
      </div>
      <ActivityRows
        key={kind + ":" + order + ":" + page}
        kind={kind}
        order={order}
        page={page}
        onPage={setPage}
      />
    </section>
  );
}

function ActivityRows({
  kind,
  order,
  page,
  onPage,
}: Query & { onPage: (page: number) => void }) {
  const load = useCallback(
    () => listStaffWriterActivity({ data: { kind, order, page } }),
    [kind, order, page],
  );
  const { data, error, refresh, refreshing } = useInboxData(load, 15_000);

  return (
    <>
      <Table aria-label="WritersWave order activity" className="min-w-[40rem]">
        <TableHeader className="bg-muted/45">
          <TableRow>
            <TableHead className="pl-4">Order</TableHead>
            <TableHead>Activity</TableHead>
            <TableHead>Details</TableHead>
            <TableHead>Updated</TableHead>
            <TableHead className="pr-4 text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {!data?.rows.length && (
            <TableRow>
              <TableCell
                colSpan={5}
                className="p-6 text-center text-muted-foreground"
              >
                {error
                  ? "Activity couldn’t load. Try refreshing."
                  : data
                    ? "No activity matches these filters."
                    : "Loading writer activity…"}
              </TableCell>
            </TableRow>
          )}
          {data?.rows.map((item) => {
            const Icon = activityIcons[item.kind];
            return (
              <TableRow key={item.id}>
                <TableCell className="pl-4 font-semibold tabular-nums">
                  {item.code}
                </TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-2">
                    <Icon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />{" "}
                    {activityLabels[item.kind]}
                  </span>
                </TableCell>
                <TableCell className="min-w-36 max-w-72 wrap-anywhere whitespace-normal">
                  {item.kind === "applicants" && (
                    <Badge variant="secondary">{item.amount} applied</Badge>
                  )}
                  {item.kind === "message" && (
                    <Badge>{item.amount} unread</Badge>
                  )}
                  {item.name && <div className="font-medium">{item.name}</div>}
                  {item.decision && (
                    <div className="text-xs text-muted-foreground">
                      {item.decision === "offered"
                        ? "Awaiting writer confirmation"
                        : "Accepted by writer"}
                    </div>
                  )}
                  {item.fileKind && (
                    <div className="text-xs text-muted-foreground">
                      {writerFileLabels[item.fileKind]}
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  <LocalTime at={item.at} />
                </TableCell>
                <TableCell className="pr-4 text-right">
                  <Button variant="outline" size="sm" asChild>
                    <Link
                      to="/admin"
                      search={{ tab: "orders", order: item.code }}
                      aria-label={`Open order ${item.code}`}
                    >
                      Open order
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={refresh}
          disabled={refreshing}
        >
          <RotateCw aria-hidden="true" />{" "}
          {refreshing ? "Refreshing…" : "Refresh"}
        </Button>
        <nav
          aria-label="Writer activity pages"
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
    </>
  );
}
