import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ClipboardList,
  FileText,
  MessageSquare,
  Users,
} from "lucide-react";
import {
  StaffWriterAnnouncements,
  StaffWriterPayouts,
} from "@/components/staff-writer-services";
import { StaffWriterPaymentRequests } from "@/components/staff-writer-finance";
import { StaffWriterTickets } from "@/components/writer-support";
import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useInboxData } from "@/lib/use-inbox-data";
import { changeWriterStatus, listStaffWriters } from "@/lib/writers.functions";
import { writerDisplayId, writerFileLabels } from "@/lib/writers";

type Writer = Awaited<ReturnType<typeof listStaffWriters>>["writers"][number];

export function StaffWriters() {
  const { data, error, refresh } = useInboxData(listStaffWriters, 15_000);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Writer | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const queries = search.trim().toLowerCase();

  async function changeStatus() {
    if (!selected || busy) return;
    setBusy(true);
    setProblem("");
    try {
      await changeWriterStatus({
        data: {
          writerId: selected.id,
          status: selected.status === "active" ? "blocked" : "active",
        },
      });
      setSelected(null);
      refresh();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Could not update this writer.",
      );
    } finally {
      setBusy(false);
    }
  }

  const writers =
    data?.writers.filter((writer) =>
      (
        writer.name +
        " " +
        writer.email +
        " " +
        writerDisplayId(writer.writerNumber)
      )
        .toLowerCase()
        .includes(queries),
    ) ?? [];
  return (
    <section className="space-y-5" aria-labelledby="staff-writers">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="staff-writers" className="text-3xl font-semibold">
          WritersWave
        </h2>
        <Button variant="outline" asChild>
          <a href="https://app.writerswave.workers.dev/">
            Open writer portal <ArrowUpRight />
          </a>
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Writer activity couldn’t load. Retrying…
        </p>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading writer accounts and assignments…
        </p>
      )}
      {data && (
        <Tabs defaultValue="activity">
          <TabsList
            aria-label="Writer management"
            className="h-auto max-w-full flex-wrap justify-start"
          >
            <TabsTrigger value="activity">Order activity</TabsTrigger>
            <TabsTrigger value="accounts">
              <Users /> Writer accounts{" "}
              <Badge variant="secondary">
                {
                  data.writers.filter((item) => item.status === "pending")
                    .length
                }{" "}
                pending
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="tickets">Support tickets</TabsTrigger>
            <TabsTrigger value="payouts">Payout accounts</TabsTrigger>
            <TabsTrigger value="payments">Payment requests</TabsTrigger>
            <TabsTrigger value="announcements">Announcements</TabsTrigger>
          </TabsList>
          <TabsContent
            value="activity"
            className="mt-3 grid gap-4 sm:grid-cols-2"
          >
            <section className="space-y-3 rounded-xl border bg-card p-4">
              <h3 className="flex items-center gap-2 font-sans text-base font-semibold">
                <ClipboardList className="size-4" /> Orders with applicants
              </h3>
              {data.applications.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No orders awaiting assignment.
                </p>
              )}
              {data.applications.map((item) => (
                <div
                  key={item.code}
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"
                >
                  <OrderLink code={item.code} />{" "}
                  <span>{item.applicants} applied</span>
                </div>
              ))}
            </section>
            <section className="space-y-3 rounded-xl border bg-card p-4">
              <h3 className="font-sans text-base font-semibold">
                Extension requests
              </h3>
              {data.extensions.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No requests awaiting review.
                </p>
              )}
              {data.extensions.map((item) => (
                <div
                  key={item.code}
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"
                >
                  <OrderLink code={item.code} />
                  <span>{item.name}</span>
                  <LocalTime
                    at={item.at}
                    className="text-xs text-muted-foreground"
                  />
                </div>
              ))}
            </section>
            <section className="space-y-3 rounded-xl border bg-card p-4">
              <h3 className="flex items-center gap-2 font-sans text-base font-semibold">
                <FileText className="size-4" /> Recent submissions
              </h3>
              {data.submissions.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Writer files will appear here.
                </p>
              )}
              {data.submissions.map((item) => (
                <div
                  key={item.code + item.at + item.name}
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="break-all font-medium">{item.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {writerFileLabels[item.kind]} · <LocalTime at={item.at} />
                    </p>
                  </div>
                  <OrderLink code={item.code} />
                </div>
              ))}
            </section>
            <section className="space-y-3 rounded-xl border bg-card p-4">
              <h3 className="flex items-center gap-2 font-sans text-base font-semibold">
                <MessageSquare className="size-4" /> Unread messages from
                writers
              </h3>
              {data.messages.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No unread writer messages.
                </p>
              )}
              {data.messages.map((item) => (
                <div
                  key={item.code}
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"
                >
                  <OrderLink code={item.code} />{" "}
                  <Badge>{item.unread} unread</Badge>
                </div>
              ))}
            </section>
          </TabsContent>
          <TabsContent value="accounts" className="mt-3 space-y-4">
            <div className="max-w-sm">
              <label
                htmlFor="search-writers"
                className="mb-1 block text-sm font-medium"
              >
                Find a writer
              </label>
              <Input
                id="search-writers"
                type="search"
                placeholder="Name or email"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Writer</TableHead>
                    <TableHead>Account status</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {writers.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="py-6 text-center text-muted-foreground"
                      >
                        No matching writer accounts.
                      </TableCell>
                    </TableRow>
                  )}
                  {writers.map((writer) => (
                    <TableRow key={writer.id}>
                      <TableCell>
                        <span className="font-medium">
                          {writer.name}
                          <span className="block text-xs font-normal text-muted-foreground">
                            {writerDisplayId(writer.writerNumber)}
                          </span>
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {writer.email}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            writer.status === "blocked"
                              ? "destructive"
                              : "secondary"
                          }
                          className="capitalize"
                        >
                          {writer.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {writer.verified
                          ? "Confirmed"
                          : "Awaiting confirmation"}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={
                            writer.status !== "active" && !writer.verified
                          }
                          onClick={() => {
                            setProblem("");
                            setSelected(writer);
                          }}
                        >
                          {writer.status === "active"
                            ? "Block"
                            : writer.status === "blocked"
                              ? "Restore access"
                              : "Approve account"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
          <TabsContent value="tickets" className="mt-3">
            <StaffWriterTickets />
          </TabsContent>
          <TabsContent value="payouts" className="mt-3">
            <StaffWriterPayouts />
          </TabsContent>
          <TabsContent value="payments" className="mt-3">
            <StaffWriterPaymentRequests />
          </TabsContent>
          <TabsContent value="announcements" className="mt-3">
            <StaffWriterAnnouncements />
          </TabsContent>
        </Tabs>
      )}
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open && !busy) setSelected(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {selected?.status === "active"
                ? "Block writer access"
                : "Activate writer account"}
            </DialogTitle>
            <DialogDescription>
              {selected?.status === "active"
                ? selected.name +
                  " will lose access to WritersWave. You can release any current assignments from the order."
                : (selected?.name ?? "This writer") +
                  " will be able to browse open orders and apply for assignments."}
            </DialogDescription>
          </DialogHeader>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setSelected(null)}
            >
              Cancel
            </Button>
            <Button
              variant={
                selected?.status === "active" ? "destructive" : "default"
              }
              disabled={busy}
              onClick={() => void changeStatus()}
            >
              {busy
                ? "Updating…"
                : selected?.status === "active"
                  ? "Block writer"
                  : "Activate writer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function OrderLink({ code }: { code: string }) {
  return (
    <Link
      to="/admin"
      search={{ tab: "orders", order: code }}
      className="font-medium text-primary underline underline-offset-4"
    >
      {code}
    </Link>
  );
}
