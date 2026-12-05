import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownToLine, UsersRound } from "lucide-react";
import { UnreadBadge } from "@/components/chat-indicators";
import { LocalTime } from "@/components/local-time";
import { StaffWriterAdjustments } from "@/components/staff-writer-finance";
import { StaffWriterPrice } from "@/components/staff-writer-price";
import { StaffWriterSupportFiles } from "@/components/staff-writer-support-files";
import { WriterChat } from "@/components/writer-chat";
import { WriterDocuments } from "@/components/writer-documents";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { stageReviewedWriterFile } from "@/lib/files.functions";
import { formatUSD } from "@/lib/pricing";
import { useInboxData } from "@/lib/use-inbox-data";
import {
  assignWriterOrder,
  getStaffWriterOrder,
  releaseWriterOrder,
  reviewWriterExtension,
} from "@/lib/writers.functions";
import { writerExtensionOptions } from "@/lib/writer-extension";
import {
  writerRejectionLabels,
  writerTierDetails,
  type WriterFileKind,
} from "@/lib/writers";

export type StaffWriterSection = "submissions" | "messages" | "extensions";

export function StaffWriterOrder({
  code,
  onDeliveryChange,
  unread,
  openMessages = false,
  initialSection,
  onRead,
}: {
  code: string;
  onDeliveryChange: () => void;
  unread?: number;
  openMessages?: boolean;
  initialSection?: StaffWriterSection;
  onRead?: () => void;
}) {
  const load = useCallback(
    () => getStaffWriterOrder({ data: { code } }),
    [code],
  );
  const { data, error, refresh } = useInboxData(load, 12_000);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const [release, setRelease] = useState(false);
  const [showMessages, setShowMessages] = useState(openMessages);
  const sectionRef = useRef<HTMLDivElement>(null);
  const hasFocusedSection = useRef(false);
  const [extensionChoices, setExtensionChoices] = useState<
    Record<string, number>
  >({});
  const [selectedWriter, setSelectedWriter] = useState("");

  useEffect(() => {
    if (!data || !sectionRef.current || hasFocusedSection.current) return;
    hasFocusedSection.current = true;
    sectionRef.current.focus({ preventScroll: true });
    sectionRef.current.scrollIntoView?.({ block: "start" });
  }, [data]);

  async function run(action: () => Promise<unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    setProblem("");
    setNotice("");
    try {
      await action();
      setNotice(message);
      setRelease(false);
      refresh();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "The writer assignment couldn’t update.",
      );
      refresh();
    } finally {
      setBusy(false);
    }
  }

  const assignment = data?.assigned;
  const eligibleIds = new Set(data?.eligibleWriters.map((writer) => writer.id));
  const selectedAccount = data?.eligibleWriters.find(
    (writer) => writer.id === selectedWriter,
  );
  function assign(writerId: string, tierRevision: number) {
    void run(async () => {
      await assignWriterOrder({ data: { code, writerId, tierRevision } });
      onDeliveryChange();
    }, "Offer sent. Waiting for the writer to confirm.");
  }

  function priceSaved(cents: number) {
    setNotice(`Writer price updated to ${formatUSD(cents / 100)}.`);
    refresh();
  }

  function stageFile(file: { id: string; kind: WriterFileKind }) {
    void run(
      async () => {
        await stageReviewedWriterFile({ data: { code, fileId: file.id } });
        onDeliveryChange();
      },
      file.kind === "final"
        ? "Final copy prepared. Add a preview, then mark it delivered."
        : "File shared in the customer portal.",
    );
  }

  const supportFiles = data && (
    <StaffWriterSupportFiles
      key={assignment?.id ?? "no-assignment"}
      assignmentId={assignment?.canMessage ? assignment.id : undefined}
      files={data.supportFiles}
      filesVisibleToWriter={data.filesVisibleToWriter}
      onShared={refresh}
    />
  );

  return (
    <section
      id="staff-writer-messages"
      className="scroll-mt-4 space-y-4 rounded-xl border bg-card p-4 sm:p-5"
      aria-label="Writer assignment"
    >
      <h3 className="flex items-center gap-2 font-sans text-base font-semibold">
        <UsersRound className="size-5 text-indigo-600" /> Writer assignment
      </h3>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Writer assignment could not load. Retrying…
        </p>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading applicants and submissions…
        </p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm font-medium">
          {notice}
        </p>
      )}
      {data &&
        (assignment ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg bg-muted/50 p-3 text-sm">
              <div>
                <p className="font-semibold">
                  {assignment.name}{" "}
                  {assignment.decision === "offered" && (
                    <Badge variant="secondary">Awaiting confirmation</Badge>
                  )}
                  {assignment.blocked && (
                    <Badge variant="destructive">Blocked</Badge>
                  )}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {formatUSD(assignment.feeCents / 100)} writer price
                </p>
                <p className="mt-1">
                  <span className="font-medium">Writer deadline</span>{" "}
                  <LocalTime at={assignment.deadline} />
                </p>
                {assignment.canMessage && (
                  <div className="mt-3">
                    <StaffWriterPrice
                      key={assignment.id}
                      assignmentId={assignment.id}
                      currentCents={assignment.feeCents}
                      onSaved={priceSaved}
                    />
                  </div>
                )}
              </div>
              {data.releaseAllowed &&
                (release ? (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => setRelease(false)}
                    >
                      Keep assignment
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            releaseWriterOrder({
                              data: { assignmentId: assignment.id },
                            }),
                          "Assignment released.",
                        )
                      }
                    >
                      Confirm release
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => setRelease(true)}
                  >
                    Release writer
                  </Button>
                ))}
            </div>
            {supportFiles}
            {data.priceIncreases.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-semibold">Price increases</h4>
                <ul className="divide-y rounded-lg border">
                  {data.priceIncreases.map((increase) => (
                    <li
                      key={increase.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="font-medium tabular-nums">
                          {formatUSD(increase.cents / 100)}
                          {increase.cents !== increase.originalCents && (
                            <span className="ml-2 text-xs font-normal text-muted-foreground">
                              Originally{" "}
                              {formatUSD(increase.originalCents / 100)}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Added <LocalTime at={increase.createdAt} />
                        </p>
                      </div>
                      <StaffWriterPrice
                        assignmentId={assignment.id}
                        currentCents={assignment.feeCents}
                        increase={increase}
                        onSaved={priceSaved}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div
              className="scroll-mt-4 space-y-2"
              ref={initialSection === "submissions" ? sectionRef : undefined}
              tabIndex={initialSection === "submissions" ? -1 : undefined}
            >
              <WriterDocuments
                files={data.documents}
                label="Private writer submissions"
                onStage={
                  assignment.canMessage && assignment.decision === "accepted"
                    ? stageFile
                    : undefined
                }
                busy={busy}
              />
              {data.documents.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Review files here before sharing. For final copies, add a
                  preview under Files for customer, then mark the order
                  delivered.
                </p>
              )}
            </div>
            {data.extensions.length > 0 && (
              <div
                className="scroll-mt-4 space-y-2"
                ref={initialSection === "extensions" ? sectionRef : undefined}
                tabIndex={initialSection === "extensions" ? -1 : undefined}
              >
                <h4 className="text-sm font-semibold">
                  Writer extension requests
                </h4>
                {data.extensions.map((extension) => (
                  <article
                    className="space-y-2 rounded-lg border p-3 text-sm"
                    key={extension.id}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">
                        Requested deadline <LocalTime at={extension.dueAt} />
                      </p>
                      <Badge variant="secondary" className="capitalize">
                        {extension.status}
                      </Badge>
                    </div>
                    {extension.grantedDueAt && (
                      <p className="text-emerald-800">
                        Granted deadline{" "}
                        <LocalTime at={extension.grantedDueAt} />
                      </p>
                    )}
                    <p className="break-words whitespace-pre-wrap">
                      {extension.reason}
                    </p>
                    <a
                      href={"/api/writer-files/" + extension.draftId}
                      className="inline-flex items-center gap-2 underline underline-offset-4"
                    >
                      <ArrowDownToLine className="size-4" />{" "}
                      {extension.draftName}
                    </a>
                    {extension.status === "pending" && (
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="grid gap-1 text-xs font-medium">
                          Extension to grant
                          <select
                            className="h-8 rounded-md border bg-background px-2 text-sm"
                            value={extensionChoices[extension.id] || ""}
                            onChange={(event) => {
                              const value = Number(event.target.value);
                              setExtensionChoices((choices) => ({
                                ...choices,
                                [extension.id]: value,
                              }));
                            }}
                          >
                            <option value="">Use requested deadline</option>
                            {writerExtensionOptions.map(([minutes, label]) => (
                              <option key={minutes} value={minutes}>
                                Add {label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <Button
                          size="sm"
                          disabled={busy || assignment.blocked}
                          onClick={() =>
                            void run(async () => {
                              await reviewWriterExtension({
                                data: {
                                  requestId: extension.id,
                                  approve: true,
                                  minutes:
                                    extensionChoices[extension.id] || undefined,
                                },
                              });
                              onRead?.();
                            }, "Writer deadline extended.")
                          }
                        >
                          Approve extension
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () =>
                                reviewWriterExtension({
                                  data: {
                                    requestId: extension.id,
                                    approve: false,
                                  },
                                }),
                              "Extension request declined.",
                            )
                          }
                        >
                          Decline
                        </Button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
            <Button
              variant="outline"
              size="sm"
              aria-expanded={showMessages}
              onClick={() => setShowMessages(!showMessages)}
            >
              {showMessages
                ? "Hide writer conversations"
                : "Open writer conversations"}
              <UnreadBadge count={unread} />
            </Button>
            {showMessages && (
              <Tabs
                defaultValue="team"
                className="scroll-mt-4"
                ref={initialSection === "messages" ? sectionRef : undefined}
                tabIndex={initialSection === "messages" ? -1 : undefined}
              >
                <TabsList aria-label="Writer conversations">
                  <TabsTrigger value="team">Support and writer</TabsTrigger>
                  {assignment.decision === "accepted" && (
                    <TabsTrigger value="client">
                      Customer and writer
                    </TabsTrigger>
                  )}
                </TabsList>
                <TabsContent value="team" className="mt-2">
                  <WriterChat
                    assignmentId={assignment.id}
                    channel="team"
                    sender="staff"
                    writable={assignment.canMessage && !assignment.blocked}
                    markReadOnOpen
                    onRead={onRead}
                  />
                </TabsContent>
                {assignment.decision === "accepted" && (
                  <TabsContent value="client" className="mt-2">
                    <WriterChat
                      assignmentId={assignment.id}
                      channel="client"
                      sender="staff"
                      writable={false}
                    />
                  </TabsContent>
                )}
              </Tabs>
            )}
          </>
        ) : (
          <>
            {!data.paid && (
              <Badge variant="outline">Order awaiting payment</Badge>
            )}
            {data.overdue && (
              <p className="text-sm font-medium text-red-700">
                This order is overdue. Its current deadline will carry over to
                the assignment.
              </p>
            )}
            {data.assignmentIssue ? (
              <p className="text-sm text-muted-foreground">
                This order’s status does not allow new assignments.
              </p>
            ) : data.eligibleWriters.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Approve a confirmed writer in{" "}
                <a
                  href="/admin?tab=writers"
                  className="font-medium underline underline-offset-4"
                >
                  Writers → Writer accounts
                </a>{" "}
                to assign this order.
              </p>
            ) : (
              <form
                className="space-y-2 rounded-lg border bg-background p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (selectedAccount)
                    assign(selectedAccount.id, selectedAccount.tierRevision);
                }}
              >
                <label
                  htmlFor="assign-writer-account"
                  className="text-sm font-semibold"
                >
                  Send an assignment offer
                </label>
                <div className="flex flex-wrap gap-2">
                  <select
                    id="assign-writer-account"
                    className="min-h-9 min-w-0 flex-1 rounded-md border bg-card px-3 text-sm"
                    value={selectedAccount?.id ?? ""}
                    onChange={(event) => setSelectedWriter(event.target.value)}
                  >
                    <option value="">Choose a writer</option>
                    {data.eligibleWriters.map((writer) => (
                      <option value={writer.id} key={writer.id}>
                        {writer.name} · {writer.email}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    type="submit"
                    disabled={busy || !selectedAccount}
                  >
                    Offer assignment
                  </Button>
                </div>
                {selectedAccount && (
                  <div role="status" className="flex flex-wrap gap-2">
                    <Badge variant="secondary">
                      {writerTierDetails[selectedAccount.tier].label} ·{" "}
                      {formatUSD(selectedAccount.offerCents / 100)}
                    </Badge>
                    <Badge variant="secondary">
                      {selectedAccount.workload.inProgress} in progress
                    </Badge>
                    <Badge variant="outline">
                      {selectedAccount.workload.onRevision} on revision
                    </Badge>
                  </div>
                )}
              </form>
            )}
            <h4 className="text-sm font-semibold">Applicants</h4>
            {data.applications.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No applications yet.
              </p>
            )}
            {data.applications.length > 0 && (
              <div className="overflow-hidden rounded-lg border">
                <Table
                  aria-label="Applicant workloads"
                  className="min-w-[24rem]"
                  containerProps={{
                    role: "region",
                    "aria-label": "Applicant workloads",
                    tabIndex: 0,
                  }}
                >
                  <TableHeader className="bg-muted/45">
                    <TableRow>
                      <TableHead scope="col" className="pl-3">
                        Writer
                      </TableHead>
                      <TableHead scope="col" className="text-center">
                        In progress
                      </TableHead>
                      <TableHead scope="col" className="text-center">
                        On revision
                      </TableHead>
                      <TableHead scope="col">Offer price</TableHead>
                      <TableHead scope="col" className="pr-3 text-right">
                        Action
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.applications.map((writer) => (
                      <TableRow key={writer.writerId}>
                        <th
                          scope="row"
                          className="wrap-anywhere py-2 pr-2 pl-3 text-left font-medium whitespace-normal"
                        >
                          {writer.name}
                        </th>
                        <TableCell className="text-center tabular-nums">
                          {writer.workload.inProgress}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {writer.workload.onRevision}
                        </TableCell>
                        <TableCell>
                          <p className="font-medium tabular-nums">
                            {formatUSD(writer.offerCents / 100)}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {writerTierDetails[writer.tier].label}
                          </p>
                        </TableCell>
                        <TableCell className="pr-3 text-right">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy || !eligibleIds.has(writer.writerId)}
                            onClick={() =>
                              assign(writer.writerId, writer.tierRevision)
                            }
                          >
                            {writer.status === "active"
                              ? "Offer assignment"
                              : writer.status === "blocked"
                                ? "Account blocked"
                                : "Awaiting approval"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </>
        ))}
      {data && <StaffWriterAdjustments key={code} code={code} />}
      {!!data?.rejections.length && (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">Declined offers</h4>
          {data.rejections.map((rejection) => (
            <div
              key={rejection.id}
              className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm"
            >
              <span>
                <strong>{rejection.name}</strong>
                {rejection.reason && (
                  <> · {writerRejectionLabels[rejection.reason]}</>
                )}
              </span>
              {rejection.at && (
                <LocalTime
                  at={rejection.at}
                  className="text-muted-foreground"
                />
              )}
            </div>
          ))}
        </div>
      )}
      {!assignment && supportFiles}
      {data && data.olderFiles.length > 0 && (
        <WriterDocuments
          files={data.olderFiles}
          label="Previous writer submissions"
        />
      )}
    </section>
  );
}
