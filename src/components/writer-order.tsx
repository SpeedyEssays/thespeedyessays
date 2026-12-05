import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Check,
  Clock,
  Download,
  FileUp,
  FolderOpen,
  TriangleAlert,
} from "lucide-react";
import { LocalTime } from "@/components/local-time";
import { WriterDocuments } from "@/components/writer-documents";
import { SupportFileList } from "@/components/writer-support-files";
import { WriterOfferActions } from "@/components/writer-offer-actions";
import { WriterChat } from "@/components/writer-chat";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { uploadWriterFile } from "@/lib/writer-file-upload";
import { formatDeadlineDistance } from "@/lib/order-deadline";
import { orderLanguages, orderSoftware } from "@/lib/order-requirements";
import { formatBytes, orderFileAccept } from "@/lib/orders";
import {
  assignmentTypeLabel,
  formatOrderLength,
  formatUSD,
  orderServices,
} from "@/lib/pricing";
import { useInboxData } from "@/lib/use-inbox-data";
import { useLiveOrderClock } from "@/lib/use-portal-clock";
import {
  applyForWriterOrder,
  finishWriterFileUpload,
  getWriterWorkOrder,
  requestWriterExtension,
  startWriterFileUpload,
} from "@/lib/writers.functions";
import {
  formatWriterDeadlineDistance,
  writerLateGraceMs,
  writerFileKinds,
  writerFileLabels,
  writerOrderTabLabels,
  type WriterChannel,
  type WriterFileKind,
} from "@/lib/writers";

type WorkOrder = Awaited<ReturnType<typeof getWriterWorkOrder>>;

export function WriterOrder({
  code,
  chat,
  tierRevision,
  onChange,
  onApplied,
  onDecline,
}: {
  code: string;
  chat?: WriterChannel;
  tierRevision: number;
  onChange: () => void;
  onApplied: () => void;
  onDecline: () => void;
}) {
  const load = useCallback(
    () => getWriterWorkOrder({ data: { code } }),
    [code],
  );
  const { data, error, refresh } = useInboxData(load, 10_000);
  const now = useLiveOrderClock();
  const [applying, setApplying] = useState(false);
  const [problem, setProblem] = useState("");
  const [appliedRevision, setAppliedRevision] = useState<number | null>(null);
  const hasApplied =
    data !== null && (data.applied || appliedRevision === data.tierRevision);
  const quoteRefreshing = data !== null && data.tierRevision < tierRevision;
  const previousTierRevision = useRef(tierRevision);
  const messagePanel = useRef<HTMLElement>(null);
  const assignmentKey = data?.assignmentId;

  useEffect(() => {
    if (previousTierRevision.current === tierRevision) return;
    previousTierRevision.current = tierRevision;
    refresh();
  }, [tierRevision, refresh]);

  useEffect(() => {
    if (chat && assignmentKey)
      messagePanel.current?.scrollIntoView?.({ block: "start" });
  }, [chat, assignmentKey]);

  function changed() {
    refresh();
    onChange();
  }

  async function apply() {
    if (!data) return;
    setApplying(true);
    setProblem("");
    try {
      await applyForWriterOrder({
        data: { code, tierRevision: data.tierRevision },
      });
      setAppliedRevision(data.tierRevision);
      refresh();
      onApplied();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "The application could not be sent.",
      );
      changed();
    } finally {
      setApplying(false);
    }
  }

  if (error)
    return (
      <p
        role="alert"
        className="rounded-xl border bg-white p-5 text-sm text-slate-700"
      >
        This order is unavailable. Return to your orders or check available
        work.
      </p>
    );
  if (!data)
    return (
      <p
        role="status"
        className="rounded-xl border bg-white p-5 text-sm text-slate-700"
      >
        Loading order brief…
      </p>
    );

  const { brief, assignmentId, stage } = data;
  const isOffer = stage === "offer";
  const remaining =
    data.writerDeadline && now !== null
      ? Date.parse(data.writerDeadline) - now
      : null;
  const isOpen =
    !stage ||
    ["applied", "offer", "active", "review", "revision"].includes(stage);
  const overdue =
    isOpen && (remaining === null ? data.overdue : remaining <= 0);
  const late =
    !data.submitted &&
    (stage === "active" || stage === "revision") &&
    remaining !== null &&
    remaining <= 0;
  const deadlineItem = stage === "revision" ? "revision" : "order";
  const canSubmit =
    stage === "active" || stage === "review" || stage === "revision";
  const software = brief.software
    ? brief.softwareDetails || orderSoftware[brief.software]
    : null;
  const briefFields = [
    ["Assignment", assignmentTypeLabel(data.type)],
    ["Subject", data.subject],
    ["Length", formatOrderLength(data.pages, data.wordCount, data.slideCount)],
    ["Service", orderServices[brief.service].label],
    ["Academic level", brief.level],
    ["Citation style", brief.style],
    ["Sources", brief.sources],
    ...(brief.language ? [["Language", orderLanguages[brief.language]]] : []),
    ...(software ? [["Software", software]] : []),
    ...(brief.speakerNotes ? [["Speaker notes", "Required"]] : []),
    ...(brief.abstractPage ? [["Abstract", "Required"]] : []),
    ...(brief.draftPreview ? [["Draft preview", "Required"]] : []),
  ];

  return (
    <article className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-200 bg-white p-5 text-slate-950 shadow-sm sm:p-6">
        <div className="min-w-0 flex-1 basis-64">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-indigo-800">{data.code}</span>
            <Badge variant="secondary">
              {stage
                ? writerOrderTabLabels[stage]
                : hasApplied
                  ? "Applied"
                  : "Available"}
            </Badge>
            {overdue && <Badge variant="destructive">Overdue</Badge>}
          </div>
          <h1 className="break-words font-sans text-2xl font-bold tracking-tight">
            {data.topic || assignmentTypeLabel(data.type)}
          </h1>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-emerald-50 px-4 py-2.5">
            <dt className="text-sm font-semibold text-emerald-900">Price</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums text-emerald-950">
              {formatUSD(data.feeCents / 100)}
            </dd>
          </div>
          <div className="rounded-xl bg-indigo-50 px-4 py-2.5">
            <dt className="flex items-center gap-1.5 text-sm font-semibold text-indigo-900">
              <Clock className="size-3.5" aria-hidden="true" />
              Deadline
            </dt>
            <dd className="mt-1 font-semibold text-indigo-950">
              {data.writerDeadline && remaining !== null && isOpen ? (
                <span
                  className={remaining < 0 ? "text-red-800" : "text-indigo-950"}
                >
                  {remaining <= 0 ? "Overdue by " : "Due in "}
                  {formatWriterDeadlineDistance(Math.abs(remaining))}
                </span>
              ) : data.writerDeadline ? (
                <LocalTime at={data.writerDeadline} />
              ) : data.overdue ? (
                <span className="text-red-800">Overdue</span>
              ) : (
                formatDeadlineDistance(data.turnaroundMs ?? 0)
              )}
              {!!data.writerDeadline && remaining !== null && isOpen && (
                <span className="mt-0.5 block text-xs font-medium text-indigo-900">
                  <LocalTime at={data.writerDeadline} />
                </span>
              )}
            </dd>
          </div>
        </dl>
      </header>

      {late && (
        <aside
          className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
          aria-label="Overdue reminder"
        >
          <TriangleAlert
            className="mt-0.5 size-5 shrink-0"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Your {deadlineItem} is overdue.</p>
            <p className="mt-1 text-sm leading-relaxed">
              {remaining > -writerLateGraceMs
                ? `Please submit the ${deadlineItem} within 20 minutes of the deadline to avoid possible penalties.`
                : `The 20-minute grace period has ended. Please submit the ${deadlineItem} and contact Support.`}
            </p>
          </div>
        </aside>
      )}
      {assignmentId && isOffer && (
        <section
          className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-5"
          aria-label="Respond to assignment"
        >
          <h2 className="font-sans text-base font-bold text-slate-950">
            Support offered you this order
          </h2>
          <p className="text-sm text-slate-700">
            Review the brief and confirm when you’re ready to start.
          </p>
          <WriterOfferActions
            assignmentId={assignmentId}
            onAnswered={(decision) => {
              changed();
              if (decision === "rejected") onDecline();
            }}
          />
        </section>
      )}
      <div
        className={
          assignmentId && !data.filesVisible
            ? "grid items-start gap-5"
            : "grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]"
        }
      >
        <section
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          aria-labelledby="writer-brief"
        >
          <h2 id="writer-brief" className="font-sans text-lg font-bold">
            Order brief
          </h2>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full table-fixed border-collapse text-left text-sm">
              <tbody className="divide-y divide-slate-200">
                {briefFields
                  .filter(([, value]) => value !== "" && value != null)
                  .map(([label, value]) => (
                    <tr key={String(label)}>
                      <th
                        scope="row"
                        className="w-2/5 border-r border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-700"
                      >
                        {label}
                      </th>
                      <td className="wrap-anywhere px-3 py-2.5 font-medium text-slate-950">
                        {value}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {brief.instructions && (
            <div>
              <h3 className="mb-2 font-sans text-sm font-bold">Instructions</h3>
              {brief.instructions.length > 650 ? (
                <details className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-indigo-900">
                    Full instructions
                  </summary>
                  <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed">
                    {brief.instructions}
                  </p>
                </details>
              ) : (
                <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed">
                  {brief.instructions}
                </p>
              )}
            </div>
          )}
          {data.filesVisible && data.materials.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-sans text-sm font-bold">
                Customer materials
              </h3>
              {data.materials.map((file) => (
                <a
                  key={file.id}
                  href={"/api/files/" + file.id}
                  className="flex items-center gap-2 rounded-lg border p-2 text-sm text-indigo-900 hover:underline"
                >
                  <Download className="size-4 shrink-0" />
                  <span className="min-w-0 break-all">{file.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-slate-500">
                    {formatBytes(file.size)}
                  </span>
                </a>
              ))}
            </section>
          )}
          {stage === "approved" && (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              Order files become available again if the order returns for
              revision.
            </p>
          )}
        </section>
        {assignmentId && data.filesVisible && (
          <div className="min-w-0 space-y-4">
            <section
              className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5 shadow-sm"
              aria-labelledby="writer-support-files-heading"
            >
              <h2
                id="writer-support-files-heading"
                className="flex items-center gap-2 font-sans text-lg font-bold"
              >
                <FolderOpen
                  className="size-5 text-indigo-800"
                  aria-hidden="true"
                />{" "}
                Support Files
              </h2>
              <SupportFileList files={data.supportFiles} />
            </section>
            {!isOffer && (
              <section
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                aria-labelledby="writer-files-heading"
              >
                <h2
                  id="writer-files-heading"
                  className="font-sans text-lg font-bold"
                >
                  Submissions to Support
                </h2>
                <p className="text-sm text-slate-600">
                  Support reviews your files and delivers the customer copy.
                </p>
                {canSubmit && (
                  <WriterUpload
                    assignmentId={assignmentId}
                    onComplete={changed}
                  />
                )}
                <WriterDocuments
                  label="Your submitted files"
                  files={data.documents}
                />
              </section>
            )}
          </div>
        )}
        {!assignmentId && (
          <section
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            aria-labelledby="writer-apply"
          >
            <h2 id="writer-apply" className="font-sans text-lg font-bold">
              Apply for this order
            </h2>
            <p className="text-sm text-slate-600">
              Support reviews applications and assigns one writer.
            </p>
            {problem && (
              <p role="alert" className="text-sm text-red-700">
                {problem}
              </p>
            )}
            <Button
              type="button"
              disabled={applying || quoteRefreshing || hasApplied}
              onClick={() => void apply()}
              className={
                hasApplied
                  ? "min-w-28 border border-emerald-200 bg-emerald-50 text-emerald-900 disabled:opacity-100"
                  : "min-w-28 bg-emerald-700 text-white hover:bg-emerald-800"
              }
            >
              {hasApplied && <Check aria-hidden="true" />}
              {applying
                ? "Applying…"
                : quoteRefreshing
                  ? "Updating price…"
                  : hasApplied
                    ? "Applied!"
                    : "Apply"}
            </Button>
          </section>
        )}
      </div>

      {assignmentId && (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          {stage !== "closed" && (
            <section
              ref={messagePanel}
              className="min-w-0 scroll-mt-5 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              aria-labelledby="writer-messages-heading"
            >
              <h2
                id="writer-messages-heading"
                className="font-sans text-lg font-bold"
              >
                Order messages
              </h2>
              <Tabs
                key={chat ?? "team"}
                defaultValue={isOffer ? "team" : (chat ?? "team")}
              >
                <TabsList aria-label="Choose recipient">
                  <TabsTrigger value="team">Support</TabsTrigger>
                  {!isOffer && (
                    <TabsTrigger value="client">Customer</TabsTrigger>
                  )}
                </TabsList>
                <TabsContent value="team" className="mt-2">
                  <WriterChat
                    assignmentId={assignmentId}
                    channel="team"
                    sender="writer"
                    filesVisible={data.filesVisible}
                    markReadOnOpen={chat === "team"}
                    onRead={onChange}
                  />
                </TabsContent>
                {!isOffer && (
                  <TabsContent value="client" className="mt-2">
                    <WriterChat
                      assignmentId={assignmentId}
                      channel="client"
                      sender="writer"
                      writable={stage !== "approved"}
                      readOnlyNotice="Customer messaging reopens if this order returns for revision."
                      markReadOnOpen={chat === "client"}
                      onRead={onChange}
                    />
                  </TabsContent>
                )}
              </Tabs>
            </section>
          )}
          {(canSubmit || data.extensions.length > 0) && (
            <WriterExtensions
              order={data}
              assignmentId={assignmentId}
              canSubmit={canSubmit}
              onComplete={changed}
            />
          )}
        </div>
      )}
    </article>
  );
}

function WriterUpload({
  assignmentId,
  onComplete,
}: {
  assignmentId: string;
  onComplete: () => void;
}) {
  const [kind, setKind] = useState<WriterFileKind>("draft");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const retry = useRef<{ file: File; kind: WriterFileKind; id: string } | null>(
    null,
  );
  const input = useRef<HTMLInputElement>(null);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = input.current?.files?.[0];
    if (!file || busy) return;
    setNotice("");
    setProblem("");
    if (
      !file.size ||
      file.size > 50 * 1024 * 1024 ||
      file.name.length > 200 ||
      !orderFileAccept
        .split(",")
        .some((extension) => file.name.toLowerCase().endsWith(extension))
    ) {
      setProblem("Choose a supported document or file up to 50 MB.");
      return;
    }
    const attempt =
      retry.current?.file === file && retry.current.kind === kind
        ? retry.current
        : { file, kind, id: crypto.randomUUID() };
    retry.current = attempt;
    setBusy(true);
    try {
      const request = { assignmentId, fileId: attempt.id };
      const target = await startWriterFileUpload({ data: request });
      if (target) await uploadWriterFile(target, file);
      await finishWriterFileUpload({
        data: { ...request, name: file.name, size: file.size, kind },
      });
      setNotice("File submitted to Support.");
      retry.current = null;
      if (input.current) input.current.value = "";
      onComplete();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "The file couldn’t be submitted.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
      onSubmit={(event) => void upload(event)}
    >
      <div className="space-y-1.5">
        <Label htmlFor="writer-upload-kind">File type</Label>
        <select
          id="writer-upload-kind"
          className="h-9 w-full rounded-md border bg-white px-2 text-sm"
          disabled={busy}
          value={kind}
          onChange={(event) => setKind(event.target.value as WriterFileKind)}
        >
          {writerFileKinds.map((value) => (
            <option key={value} value={value}>
              {writerFileLabels[value]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="writer-upload-file">Upload a file</Label>
        <Input
          id="writer-upload-file"
          type="file"
          ref={input}
          accept={orderFileAccept}
          disabled={busy}
          required
          className="bg-white"
        />
      </div>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-indigo-900">
          {notice}
        </p>
      )}
      <Button
        type="submit"
        size="sm"
        disabled={busy}
        className="bg-indigo-600 text-white hover:bg-indigo-700"
      >
        <FileUp /> {busy ? "Uploading…" : "Submit to Support"}
      </Button>
    </form>
  );
}

function WriterExtensions({
  order,
  assignmentId,
  canSubmit,
  onComplete,
}: {
  order: WorkOrder;
  assignmentId: string;
  canSubmit: boolean;
  onComplete: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const drafts = order.documents.filter((file) => file.kind === "draft");
  const pending = order.extensions.some((item) => item.status === "pending");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setProblem("");
    setNotice("");
    try {
      await requestWriterExtension({
        data: {
          assignmentId,
          draftId: String(fields.get("draftId") ?? ""),
          hours: Number(fields.get("hours")),
          reason: String(fields.get("reason") ?? ""),
        },
      });
      form.reset();
      setNotice("Extension request sent to Support.");
      onComplete();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "The extension request couldn’t be sent.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      aria-labelledby="writer-extension-heading"
    >
      <h2 id="writer-extension-heading" className="font-sans text-lg font-bold">
        Deadline extensions
      </h2>
      {order.extensions.map((item) => (
        <div key={item.id} className="space-y-1 rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <LocalTime at={item.dueAt} />
            <Badge variant="secondary" className="capitalize">
              {item.status}
            </Badge>
          </div>
          <p className="break-words whitespace-pre-wrap">{item.reason}</p>
          {order.filesVisible && item.draftName && (
            <p className="break-all text-xs text-slate-500">{item.draftName}</p>
          )}
        </div>
      ))}
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-indigo-900">
          {notice}
        </p>
      )}
      {canSubmit &&
        !pending &&
        (drafts.length === 0 ? (
          <p className="text-sm text-slate-600">
            Submit a draft to Support before requesting extra time.
          </p>
        ) : (
          <form className="space-y-3" onSubmit={(event) => void send(event)}>
            <div className="space-y-1.5">
              <Label htmlFor="writer-extension-draft">
                Attach a submitted draft
              </Label>
              <select
                id="writer-extension-draft"
                name="draftId"
                required
                className="h-9 w-full rounded-md border bg-white px-2 text-sm"
              >
                {drafts.map((draft) => (
                  <option key={draft.id} value={draft.id}>
                    {draft.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="writer-extension-hours">Additional hours</Label>
              <Input
                id="writer-extension-hours"
                name="hours"
                type="number"
                min="1"
                max="336"
                step="1"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="writer-extension-reason">
                Reason for extension
              </Label>
              <Textarea
                id="writer-extension-reason"
                name="reason"
                minLength={5}
                maxLength={2000}
                rows={3}
                required
              />
            </div>
            <Button type="submit" size="sm" disabled={busy} variant="outline">
              {busy ? "Sending…" : "Request extension"}
            </Button>
          </form>
        ))}
    </section>
  );
}
