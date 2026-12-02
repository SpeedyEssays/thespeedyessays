import { type FormEvent, useCallback, useRef, useState } from "react";
import { Clock, Download, FileUp } from "lucide-react";
import { LocalTime } from "@/components/local-time";
import { WriterDocuments } from "@/components/staff-writer-order";
import { WriterChat } from "@/components/writer-chat";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { uploadPrivateOrderFile } from "@/lib/customer-file-upload";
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
import {
  applyForWriterOrder,
  finishWriterFileUpload,
  getWriterWorkOrder,
  requestWriterExtension,
  startWriterFileUpload,
} from "@/lib/writers.functions";
import {
  writerFileKinds,
  writerFileLabels,
  writerOrderTabLabels,
  type WriterFileKind,
} from "@/lib/writers";

type WorkOrder = Awaited<ReturnType<typeof getWriterWorkOrder>>;

export function WriterOrder({
  code,
  onChange,
}: {
  code: string;
  onChange: () => void;
}) {
  const load = useCallback(
    () => getWriterWorkOrder({ data: { code } }),
    [code],
  );
  const { data, error, refresh } = useInboxData(load, 10_000);
  const [applying, setApplying] = useState(false);
  const [problem, setProblem] = useState("");
  const [applied, setApplied] = useState(false);

  function changed() {
    refresh();
    onChange();
  }

  async function apply() {
    setApplying(true);
    setProblem("");
    try {
      await applyForWriterOrder({ data: { code } });
      setApplied(true);
      changed();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "The application could not be sent.",
      );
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
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-indigo-800">{data.code}</span>
            <Badge variant="secondary">
              {stage
                ? writerOrderTabLabels[stage]
                : applied || data.applied
                  ? "Applied"
                  : "Available"}
            </Badge>
          </div>
          <h1 className="break-words font-sans text-2xl font-bold tracking-tight">
            {data.topic || assignmentTypeLabel(data.type)}
          </h1>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <div>
            <p className="text-xs text-slate-500">Writer fee</p>
            <p className="mt-0.5 font-bold">{formatUSD(data.feeCents / 100)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">
              {assignmentId ? "Your deadline" : "Estimated time"}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 font-semibold">
              <Clock className="size-4 text-indigo-600" aria-hidden="true" />
              {data.writerDeadline ? (
                <LocalTime at={data.writerDeadline} />
              ) : (
                formatDeadlineDistance(data.turnaroundMs ?? 0)
              )}
            </p>
          </div>
        </div>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          aria-labelledby="writer-brief"
        >
          <h2 id="writer-brief" className="font-sans text-lg font-bold">
            Order brief
          </h2>
          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
            {briefFields
              .filter(([, value]) => value !== "")
              .map(([label, value]) => (
                <div key={label as string}>
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className="mt-0.5 break-words font-medium">{value}</dd>
                </div>
              ))}
          </dl>
          {brief.instructions && (
            <div>
              <h3 className="mb-2 font-sans text-sm font-bold">Instructions</h3>
              <p className="break-words whitespace-pre-wrap text-sm leading-relaxed">
                {brief.instructions}
              </p>
            </div>
          )}
          {assignmentId && data.materials.length > 0 && (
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
        </section>
        {assignmentId ? (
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
              <WriterUpload assignmentId={assignmentId} onComplete={changed} />
            )}
            <WriterDocuments
              label="Your submitted files"
              files={data.documents}
            />
          </section>
        ) : (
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
              disabled={applying || applied || data.applied}
              onClick={() => void apply()}
              className="bg-indigo-600 text-white hover:bg-indigo-700"
            >
              {applying
                ? "Applying…"
                : applied || data.applied
                  ? "Application sent"
                  : "Apply for order"}
            </Button>
          </section>
        )}
      </div>

      {assignmentId && (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          {stage !== "closed" && (
            <section
              className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              aria-labelledby="writer-messages-heading"
            >
              <h2
                id="writer-messages-heading"
                className="font-sans text-lg font-bold"
              >
                Order messages
              </h2>
              <Tabs defaultValue="team">
                <TabsList aria-label="Choose recipient">
                  <TabsTrigger value="team">Support</TabsTrigger>
                  <TabsTrigger value="client">Customer</TabsTrigger>
                </TabsList>
                <TabsContent value="team" className="mt-2">
                  <WriterChat
                    assignmentId={assignmentId}
                    channel="team"
                    sender="writer"
                    onRead={onChange}
                  />
                </TabsContent>
                <TabsContent value="client" className="mt-2 space-y-2">
                  <p className="text-xs text-slate-600">
                    {data.lastCustomerSeen ? (
                      <>
                        Customer last online{" "}
                        <LocalTime at={data.lastCustomerSeen} />
                      </>
                    ) : (
                      "Customer last online unavailable"
                    )}
                  </p>
                  <WriterChat
                    assignmentId={assignmentId}
                    channel="client"
                    sender="writer"
                    onRead={onChange}
                  />
                </TabsContent>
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
      if (target) await uploadPrivateOrderFile(target, file);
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
          <p className="break-all text-xs text-slate-500">{item.draftName}</p>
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
