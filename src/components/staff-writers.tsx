import { useCallback, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  MailPlus,
  MessageSquare,
  Pencil,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { StaffWriterVerificationDialog } from "@/components/staff-writer-verification";
import { StaffWriterGmail } from "@/components/staff-writer-gmail";
import { StaffWriterActivity } from "@/components/staff-writer-activity";
import type { StaffWriterSection } from "@/components/staff-writer-order";
import {
  StaffWriterAnnouncements,
  StaffWriterPayouts,
} from "@/components/staff-writer-services";
import { StaffWriterPaymentRequests } from "@/components/staff-writer-finance";
import { StaffWriterTickets } from "@/components/writer-support";
import { WriterApplicationDocumentList } from "@/components/writer-application-documents";
import { WriterTierBadge } from "@/components/writer-tier-badge";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  changeStaffWriterTier,
  changeWriterStatus,
  editStaffWriterProfile,
  listStaffWriters,
  retryWriterDecisionEmail,
} from "@/lib/staff-writer-accounts.functions";
import { getWriterAssessmentForStaff } from "@/lib/writer-assessment.functions";
import { inviteWriter } from "@/lib/writer-invitations.functions";
import { openStaffWriterManagerChat } from "@/lib/writer-services.functions";
import {
  writerAssessmentLabels,
  writerQuizLength,
  writerQuizPassScore,
} from "@/lib/writer-assessment";
import { useInboxData } from "@/lib/use-inbox-data";
import {
  writerBlockReasonLabels,
  writerBlockReasons,
  writerDecisionEmailIssue,
  type WriterBlockReason,
} from "@/lib/writer-decision-email";
import {
  writerDisplayId,
  writerTierDetails,
  writerTierOptions,
  writerTiers,
  type WriterTier,
} from "@/lib/writers";
import type { AdminOrderView } from "@/lib/orders";

type Writer = Awaited<ReturnType<typeof listStaffWriters>>[number];
type Decision = "active" | "blocked" | "declined";
const writersPerPage = 10;

function DecisionEmailStatus({ email }: { email: Writer["decisionEmail"] }) {
  if (!email) return <span className="text-muted-foreground">—</span>;

  const label =
    email.decision === "approved"
      ? "Welcome email"
      : email.decision === "blocked"
        ? "Block notice"
        : "Decline email";
  if (email.state === "sent")
    return <p className="text-sm text-emerald-800">{label} sent</p>;
  if (email.state === "legacy")
    return (
      <p className="text-sm text-muted-foreground">{label} previously queued</p>
    );
  if (email.state === "needs-review")
    return (
      <div className="max-w-52 whitespace-normal text-amber-900">
        <p className="text-sm font-medium">Delivery needs review</p>
        <p className="text-xs">
          Check the sender’s Sent folder before resending.
        </p>
      </div>
    );
  return (
    <div className="max-w-52 whitespace-normal">
      <p className="text-sm font-medium">{label} queued</p>
      {email.issue && (
        <p className="text-xs text-muted-foreground">
          {writerDecisionEmailIssue(email.issue)}
        </p>
      )}
    </div>
  );
}

export function StaffWriters({
  canManageStaff,
  activityCode,
  activityOrder,
  activitySection,
  replyNotice,
  onOrderRead,
}: {
  canManageStaff: boolean;
  activityCode?: string;
  activityOrder: AdminOrderView | null;
  activitySection?: StaffWriterSection;
  replyNotice?: string;
  onOrderRead: () => void;
}) {
  const { data, error, refresh } = useInboxData(listStaffWriters, 15_000);
  const [search, setSearch] = useState("");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [levelFilter, setLevelFilter] = useState<WriterTier | "">("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Writer | null>(null);
  const [editing, setEditing] = useState<Writer | null>(null);
  const [changingLevel, setChangingLevel] = useState<Writer | null>(null);
  const [inviting, setInviting] = useState<{
    name: string;
    email: string;
  } | null>(null);
  const [archive, setArchive] = useState<Writer | null>(null);
  const [tab, setTab] = useState("activity");
  const [managerThreadId, setManagerThreadId] = useState<string>();
  const [verificationDialog, setVerificationDialog] = useState<{
    writer: Writer;
    mode: "request" | "review";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [blockReason, setBlockReason] = useState<WriterBlockReason | "">("");
  const [blockDetail, setBlockDetail] = useState("");
  const query = search.trim().toLowerCase();
  const writers =
    data?.filter(
      (writer) =>
        (!onlineOnly || (writer.online && !error)) &&
        (!levelFilter || writer.tier === levelFilter) &&
        [writer.name, writer.email, writerDisplayId(writer.writerNumber)]
          .join(" ")
          .toLowerCase()
          .includes(query),
    ) ?? [];
  const onlineCount = !error
    ? data?.filter((writer) => writer.online).length
    : undefined;
  const ready =
    data?.filter(
      (writer) => writer.status === "pending" && writer.assessment === "review",
    ).length ?? 0;
  const pages = Math.max(1, Math.ceil(writers.length / writersPerPage));
  const currentPage = Math.min(page, pages);

  async function change(writer: Writer, status: Decision) {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const result = await changeWriterStatus({
        data: {
          writerId: writer.id,
          status,
          previousStatus: writer.status,
          ...(status === "blocked" && {
            blockReason: blockReason || undefined,
            blockDetail: blockReason === "other" ? blockDetail : undefined,
          }),
        },
      });
      setSelected(null);
      refresh();
      const saved =
        status === "declined"
          ? "Application declined."
          : status === "blocked"
            ? "Writer access blocked."
            : writer.status === "pending"
              ? "Writer approved."
              : "Writer access restored.";
      if (
        result.decisionEmail &&
        result.decisionEmail !== "queued" &&
        result.decisionEmail !== "sent"
      ) {
        toast.warning(saved, {
          description: writerDecisionEmailIssue(result.decisionEmail),
        });
      } else {
        toast.success(saved, {
          description:
            result.decisionEmail === "queued"
              ? status === "blocked"
                ? "The block notice is queued for automatic delivery."
                : "The decision email is queued for automatic delivery."
              : result.decisionEmail === "sent"
                ? "Gmail accepted the decision email."
                : undefined,
        });
      }
    } catch (failure) {
      refresh();
      const message =
        failure instanceof Error
          ? failure.message
          : "Could not update this writer.";
      if (selected) setProblem(message);
      else toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function messageWriter(writer: Writer) {
    setBusy(true);
    try {
      const { id } = await openStaffWriterManagerChat({
        data: { writerId: writer.id },
      });
      setManagerThreadId(id);
      setTab("tickets");
    } catch (failure) {
      toast.error(
        failure instanceof Error
          ? failure.message
          : "Couldn’t open the Writer Manager chat.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function retryEmail(writer: Writer) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await retryWriterDecisionEmail({
        data: {
          writerId: writer.id,
          blocked: writer.decisionEmail?.decision === "blocked",
        },
      });
      if (result === "sent")
        toast.success("Gmail accepted the decision email.");
      else if (result === "waiting") toast.info("Refreshing email status.");
      else toast.warning(writerDecisionEmailIssue(result));
    } catch {
      toast.error("Couldn’t check delivery. The queued email will be retried.");
    } finally {
      refresh();
      setBusy(false);
    }
  }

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
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList
          aria-label="Writer management"
          className="h-auto max-w-full flex-wrap justify-start"
        >
          <TabsTrigger value="activity">Order activity</TabsTrigger>
          <TabsTrigger value="accounts">
            <Users /> Writer accounts
            {ready > 0 && <Badge variant="secondary">{ready} to review</Badge>}
          </TabsTrigger>
          <TabsTrigger value="tickets">Support tickets</TabsTrigger>
          <TabsTrigger value="payouts">Payout accounts</TabsTrigger>
          <TabsTrigger value="payments">Payment requests</TabsTrigger>
          <TabsTrigger value="announcements">Announcements</TabsTrigger>
        </TabsList>
        <TabsContent value="activity" className="mt-3">
          <StaffWriterActivity
            selectedCode={activityCode}
            selectedOrder={activityOrder}
            selectedSection={activitySection}
            replyNotice={replyNotice}
            onRead={onOrderRead}
          />
        </TabsContent>
        <TabsContent value="accounts" className="mt-3 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="grid w-full max-w-sm gap-1 text-sm font-medium">
              Find a writer
              <Input
                type="search"
                placeholder="Name, email or writer ID"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Writer level
              <select
                className="h-9 rounded-md border bg-background px-2"
                value={levelFilter}
                onChange={(event) => {
                  setLevelFilter(event.target.value as WriterTier | "");
                  setPage(1);
                }}
              >
                <option value="">All levels</option>
                {writerTiers.map((tier) => (
                  <option key={tier} value={tier}>
                    {writerTierDetails[tier].label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={onlineOnly ? "secondary" : "outline"}
                aria-pressed={onlineOnly}
                onClick={() => {
                  setOnlineOnly(!onlineOnly);
                  setPage(1);
                }}
              >
                Online only {onlineCount !== undefined && `(${onlineCount})`}
              </Button>
              <StaffWriterGmail
                canManageStaff={canManageStaff}
                onConnect={refresh}
              />
              <Button
                type="button"
                onClick={() => setInviting({ name: "", email: "" })}
              >
                <MailPlus aria-hidden="true" /> Invite writer
              </Button>
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              Writer accounts couldn’t load. Retrying…
            </p>
          )}
          {!data && !error && (
            <p role="status" className="text-sm text-muted-foreground">
              Loading writer accounts…
            </p>
          )}
          {data && (
            <section
              className="overflow-hidden rounded-xl border bg-card"
              aria-label="Writer accounts"
            >
              <Table className="min-w-[52rem]">
                <TableHeader className="bg-muted/45">
                  <TableRow>
                    <TableHead className="pl-4">Writer</TableHead>
                    <TableHead>Account status</TableHead>
                    <TableHead>Application</TableHead>
                    <TableHead>Decision email</TableHead>
                    <TableHead>Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {writers.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="p-6 text-center text-muted-foreground"
                      >
                        {onlineOnly && !query && !levelFilter && !error
                          ? "No writers are online right now."
                          : "No matching writer accounts."}
                      </TableCell>
                    </TableRow>
                  )}
                  {writers
                    .slice(
                      (currentPage - 1) * writersPerPage,
                      currentPage * writersPerPage,
                    )
                    .map((writer) => (
                      <TableRow key={writer.id}>
                        <TableCell className="pl-4">
                          <p className="font-semibold">{writer.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {writerDisplayId(writer.writerNumber)} ·{" "}
                            {writer.email}
                          </p>
                          <p
                            className={
                              writer.online && !error
                                ? "mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800"
                                : "mt-1 text-xs text-muted-foreground"
                            }
                          >
                            {writer.online && !error && (
                              <span
                                aria-hidden="true"
                                className="size-2 rounded-full bg-emerald-600"
                              />
                            )}
                            {error
                              ? "Activity unavailable"
                              : writer.online
                                ? "Online"
                                : "Offline"}
                          </p>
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
                            {writer.status === "pending" &&
                            writer.assessment === "declined"
                              ? "Declined"
                              : writer.status === "restricted"
                                ? "Verification required"
                                : writer.status}
                          </Badge>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <WriterTierBadge tier={writer.tier} />
                            <span className="text-xs text-muted-foreground">
                              {writerTierDetails[writer.tier].sharePercent}%
                            </span>
                          </div>
                          {writer.status === "restricted" &&
                            writer.verificationStatus === "submitted" && (
                              <p className="mt-1 text-xs text-emerald-800">
                                Response received
                              </p>
                            )}
                          {writer.status === "blocked" &&
                            writer.verificationStatus === "expired" && (
                              <p className="mt-1 text-xs text-muted-foreground">
                                Verification deadline missed
                              </p>
                            )}
                        </TableCell>
                        <TableCell>
                          {writer.status === "pending"
                            ? writer.verified
                              ? writerAssessmentLabels[writer.assessment]
                              : writer.invited
                                ? "Awaiting invitation acceptance"
                                : "Awaiting email confirmation"
                            : writer.submitted
                              ? "Completed"
                              : "—"}
                          {writer.invited && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Staff invitation
                            </p>
                          )}
                        </TableCell>
                        <TableCell>
                          <DecisionEmailStatus email={writer.decisionEmail} />
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => setEditing(writer)}
                            >
                              <Pencil aria-hidden="true" /> Edit profile
                            </Button>
                            {writerTierOptions(writer.tier, canManageStaff)
                              .length > 0 && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => setChangingLevel(writer)}
                              >
                                {canManageStaff ? "Change level" : "Downgrade"}
                              </Button>
                            )}
                            {writer.invited && !writer.verified && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  setInviting({
                                    name: writer.name,
                                    email: writer.email,
                                  })
                                }
                              >
                                Resend invitation
                              </Button>
                            )}
                            {writer.status === "active" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void messageWriter(writer)}
                              >
                                <MessageSquare aria-hidden="true" /> Message
                                writer
                              </Button>
                            )}
                            {writer.documentsSubmitted &&
                              writer.status !== "pending" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setArchive(writer)}
                                >
                                  View application
                                </Button>
                              )}
                            {writer.status !== "restricted" &&
                              (writer.status !== "pending" ||
                                writer.submitted) && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={
                                    busy ||
                                    (!writer.verified &&
                                      writer.status !== "active")
                                  }
                                  onClick={() => {
                                    setProblem("");
                                    setBlockReason("");
                                    setBlockDetail("");
                                    setSelected(writer);
                                  }}
                                >
                                  {writer.status === "active"
                                    ? "Block"
                                    : writer.status === "blocked"
                                      ? "Restore access"
                                      : "Review application"}
                                </Button>
                              )}
                            {writer.status === "active" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  setVerificationDialog({
                                    writer,
                                    mode: "request",
                                  })
                                }
                              >
                                Request verification
                              </Button>
                            )}
                            {(writer.verificationStatus ||
                              writer.status === "restricted") && (
                              <Button
                                type="button"
                                size="sm"
                                variant={
                                  writer.status === "restricted"
                                    ? "default"
                                    : "outline"
                                }
                                disabled={busy}
                                onClick={() =>
                                  setVerificationDialog({
                                    writer,
                                    mode: "review",
                                  })
                                }
                              >
                                Verification Center
                              </Button>
                            )}
                            {writer.decisionEmail?.state === "queued" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void retryEmail(writer)}
                              >
                                Retry email
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
              {pages > 1 && (
                <nav
                  aria-label="Writer account pages"
                  className="flex items-center justify-end gap-2 border-t p-3"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage === 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {currentPage} of {pages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage === pages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    Next
                  </Button>
                </nav>
              )}
            </section>
          )}
        </TabsContent>
        <TabsContent value="tickets" className="mt-3">
          <StaffWriterTickets
            key={managerThreadId ?? "tickets"}
            initialTicketId={managerThreadId}
          />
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
      {editing && (
        <WriterProfileEditor
          writer={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
      {changingLevel && (
        <WriterLevelDialog
          writer={changingLevel}
          canManageStaff={canManageStaff}
          onClose={() => setChangingLevel(null)}
          onSaved={() => {
            setChangingLevel(null);
            refresh();
          }}
        />
      )}
      {inviting && (
        <WriterInviteDialog
          recipient={inviting}
          onClose={() => setInviting(null)}
          onSent={() => {
            setInviting(null);
            refresh();
          }}
        />
      )}
      <Dialog
        open={archive !== null}
        onOpenChange={(open) => {
          if (!open) setArchive(null);
        }}
      >
        {archive && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>Writer application</DialogTitle>
              <DialogDescription>{archive.name}</DialogDescription>
            </DialogHeader>
            <ApplicationReview
              writer={archive}
              busy={false}
              problem=""
              onClose={() => setArchive(null)}
            />
          </DialogContent>
        )}
      </Dialog>
      {verificationDialog && (
        <StaffWriterVerificationDialog
          key={verificationDialog.writer.id + ":" + verificationDialog.mode}
          writerId={verificationDialog.writer.id}
          writerName={verificationDialog.writer.name}
          mode={verificationDialog.mode}
          onClose={() => setVerificationDialog(null)}
          onChange={() => {
            setVerificationDialog(null);
            refresh();
          }}
        />
      )}
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setSelected(null);
        }}
      >
        {selected && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {selected.status === "active"
                  ? "Block writer access"
                  : selected.status === "blocked"
                    ? "Restore writer access"
                    : "Review writer application"}
              </DialogTitle>
              <DialogDescription>
                {selected.name} · {selected.email}
              </DialogDescription>
            </DialogHeader>
            {selected.status === "pending" ? (
              <ApplicationReview
                key={selected.id}
                writer={selected}
                busy={busy}
                problem={problem}
                onClose={() => setSelected(null)}
                onDecision={(status) => void change(selected, status)}
              />
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  {selected.status === "active"
                    ? "This writer will lose access to WritersWave. Current assignments can be released from their orders."
                    : "This writer will regain access to WritersWave."}
                </p>
                {selected.status === "active" && (
                  <div className="grid gap-3">
                    <label className="grid gap-1.5 text-sm font-medium">
                      Reason shown in the writer’s email
                      <select
                        className="h-9 rounded-md border bg-background px-2"
                        value={blockReason}
                        onChange={(event) =>
                          setBlockReason(
                            event.target.value as WriterBlockReason | "",
                          )
                        }
                      >
                        <option value="">Choose a reason</option>
                        {writerBlockReasons.map((reason) => (
                          <option key={reason} value={reason}>
                            {writerBlockReasonLabels[reason]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {blockReason === "other" && (
                      <label className="grid gap-1.5 text-sm font-medium">
                        Reason for blocking access
                        <Textarea
                          value={blockDetail}
                          onChange={(event) =>
                            setBlockDetail(event.target.value)
                          }
                          rows={3}
                          maxLength={500}
                        />
                      </label>
                    )}
                  </div>
                )}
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
                      selected.status === "active" ? "destructive" : "default"
                    }
                    disabled={
                      busy ||
                      (selected.status === "active" &&
                        (!blockReason ||
                          (blockReason === "other" &&
                            blockDetail.trim().length < 5)))
                    }
                    onClick={() =>
                      void change(
                        selected,
                        selected.status === "active" ? "blocked" : "active",
                      )
                    }
                  >
                    {busy
                      ? "Updating…"
                      : selected.status === "active"
                        ? "Block writer"
                        : "Restore access"}
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

function ApplicationReview({
  writer,
  busy,
  problem,
  onClose,
  onDecision,
}: {
  writer: Writer;
  busy: boolean;
  problem: string;
  onClose: () => void;
  onDecision?: (status: Decision) => void;
}) {
  const load = useCallback(
    () => getWriterAssessmentForStaff({ data: { writerId: writer.id } }),
    [writer.id],
  );
  const { data, error, refresh } = useInboxData(load, 30_000);
  const ready = data?.documentsSubmitted && !data.declined && writer.verified;
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          The submission couldn’t load.{" "}
          <button type="button" className="underline" onClick={refresh}>
            Try again
          </button>
        </p>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the application…
        </p>
      )}
      {data && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
            {data.invited ? (
              <Badge variant="secondary">Staff invitation</Badge>
            ) : (
              <div className="flex items-center gap-2">
                <span className="font-semibold">
                  Quiz {data.score}/{writerQuizLength}
                </span>
                <Badge variant="secondary">
                  {(data.score ?? 0) >= writerQuizPassScore
                    ? "Passed"
                    : "Below the pass mark"}
                </Badge>
              </div>
            )}
            <LocalTime at={data.submittedAt} />
          </div>
          {!data.invited && (
            <>
              <section className="space-y-2">
                <h3 className="font-sans text-sm font-semibold">
                  Essay prompt
                </h3>
                <p className="text-sm text-muted-foreground">{data.prompt}</p>
              </section>
              <section className="space-y-2">
                <h3 className="font-sans text-sm font-semibold">
                  Writer’s essay
                </h3>
                <p className="wrap-anywhere whitespace-pre-wrap rounded-lg border bg-card p-4 text-sm leading-6">
                  {data.essay}
                </p>
              </section>
            </>
          )}
          <section className="space-y-2">
            <h3 className="font-sans text-sm font-semibold">
              Application documents
            </h3>
            {data.documentsSubmitted ? (
              <>
                {onDecision && !data.declined && (
                  <p className="text-sm text-muted-foreground">
                    Check that the ID is valid, the qualification is readable,
                    and each sample uses the stated citation style before
                    approving.
                  </p>
                )}
                <WriterApplicationDocumentList
                  documents={data.documents}
                  approved={writer.status === "active"}
                />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Waiting for the writer to submit their documents and samples.
              </p>
            )}
          </section>
          {data.declined && (
            <p className="text-sm font-medium text-muted-foreground">
              This application was declined.
            </p>
          )}
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onClose}>
          Close
        </Button>
        {onDecision && (
          <>
            <Button
              variant="outline"
              className="text-destructive"
              disabled={busy || !ready}
              onClick={() => onDecision("declined")}
            >
              Decline application
            </Button>
            <Button
              disabled={busy || !ready}
              onClick={() => onDecision("active")}
            >
              {busy ? "Saving decision…" : "Approve and welcome"}
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}

function WriterLevelDialog({
  writer,
  canManageStaff,
  onClose,
  onSaved,
}: {
  writer: Writer;
  canManageStaff: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [tier, setTier] = useState<WriterTier | "">("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const options = writerTierOptions(writer.tier, canManageStaff);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tier || saving) return;
    setSaving(true);
    setProblem("");
    try {
      const result = await changeStaffWriterTier({
        data: {
          writerId: writer.id,
          currentTier: writer.tier,
          currentTierRevision: writer.tierRevision,
          tier,
        },
      });
      toast.success(
        `${writer.name} is now at ${writerTierDetails[result.tier].label} level.`,
      );
      onSaved();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t change this writer’s level.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {canManageStaff
              ? `Change level for ${writer.name}`
              : `Downgrade ${writer.name}`}
          </DialogTitle>
          <DialogDescription>
            Current level {writerTierDetails[writer.tier].label} (
            {writerTierDetails[writer.tier].sharePercent}%). Pending
            applications and unconfirmed offers return to Available orders at
            the new rate. Confirmed assignments keep their agreed price.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <label className="grid gap-1.5 text-sm font-semibold">
            New writer level
            <select
              className="h-10 rounded-md border bg-background px-3 font-normal"
              value={tier}
              onChange={(event) =>
                setTier(event.target.value as WriterTier | "")
              }
              disabled={saving}
              required
            >
              <option value="">Choose a level</option>
              {options.map((option) => (
                <option key={option} value={option}>
                  {writerTierDetails[option].label} ·{" "}
                  {writerTierDetails[option].sharePercent}%
                </option>
              ))}
            </select>
          </label>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !tier}>
              {saving ? "Saving…" : "Save level"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function WriterInviteDialog({
  recipient,
  onClose,
  onSent,
}: {
  recipient: { name: string; email: string };
  onClose: () => void;
  onSent: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const resend = Boolean(recipient.email);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email")).trim();
    setSending(true);
    setProblem("");
    try {
      await inviteWriter({
        data: { name: String(fields.get("name")).trim(), email },
      });
      toast.success(`WritersWave invitation queued for ${email}.`);
      onSent();
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "Couldn’t send the invitation.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !sending) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {resend ? "Resend writer invitation" : "Invite a writer"}
          </DialogTitle>
          <DialogDescription>
            WritersWave emails a secure link to set a password and go straight
            to document verification. The Editorial Team reviews the documents
            before activating the account.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={send} className="space-y-4">
          <label className="grid gap-1.5 text-sm font-semibold">
            Full name
            <Input
              name="name"
              autoComplete="off"
              defaultValue={recipient.name}
              maxLength={100}
              readOnly={resend}
              required
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Email address
            <Input
              name="email"
              type="email"
              autoComplete="off"
              defaultValue={recipient.email}
              maxLength={254}
              readOnly={resend}
              required
            />
          </label>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={sending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={sending}>
              {sending
                ? "Queuing…"
                : resend
                  ? "Resend invitation"
                  : "Send invitation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function WriterProfileEditor({
  writer,
  onClose,
  onSaved,
}: {
  writer: Writer;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setSaving(true);
    setProblem("");
    try {
      await editStaffWriterProfile({
        data: {
          writerId: writer.id,
          name: String(fields.get("name")),
          phone: String(fields.get("phone") ?? ""),
        },
      });
      toast.success("Writer profile saved.");
      onSaved();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t save this profile.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit writer profile</DialogTitle>
          <DialogDescription>
            {writerDisplayId(writer.writerNumber)} · {writer.email}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <label className="grid gap-1.5 text-sm font-semibold">
            Writer name
            <Input
              name="name"
              defaultValue={writer.name}
              maxLength={100}
              required
              disabled={saving}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Phone number
            <Input
              name="phone"
              type="tel"
              defaultValue={writer.phone ?? ""}
              maxLength={40}
              disabled={saving}
            />
            <span className="text-xs font-normal text-muted-foreground">
              Include the international country code.
            </span>
          </label>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save profile"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
