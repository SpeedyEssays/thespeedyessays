import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Clock,
  FileUp,
  Headphones,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { LocalTime } from "@/components/local-time";
import { SignOut } from "@/components/sign-out";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { WriterVerificationCenter } from "@/components/writer-verification-center";
import { WriterSupportWidget } from "@/components/writer-support";
import { handlePortalSessionError } from "@/lib/portal-toasts";
import { useInboxData } from "@/lib/use-inbox-data";
import { useOrderClock } from "@/lib/use-portal-clock";
import { uploadWriterFile } from "@/lib/writer-file-upload";
import { formatWriterDeadlineDistance } from "@/lib/writers";
import {
  getWriterVerification,
  submitWriterVerification,
} from "@/lib/writer-verification.functions";
import {
  maxWriterVerificationFileBytes,
  maxWriterVerificationFileMb,
  writerVerificationBucket,
  writerVerificationEvidenceLabels,
  writerVerificationFileAccept,
  writerVerificationFileType,
  writerVerificationReasonLabels,
} from "@/lib/writer-verification";
import { WriterBrand, WriterCopyright } from "./brand";

type Verification = Awaited<ReturnType<typeof getWriterVerification>>;

async function loadVerification() {
  const request = await getWriterVerification();
  if (!request) window.location.replace("/writers");
  return request;
}

export function WriterVerification({ initial }: { initial: Verification }) {
  const { data, error, refresh } = useInboxData(loadVerification, 10_000);
  const request = data ?? initial;
  const now = useOrderClock();
  const remaining =
    now !== null && request ? Date.parse(request.deadline) - now : null;
  const awaitingSubmission = request?.status === "requested";
  const deadlineReached =
    awaitingSubmission && remaining !== null && remaining <= 0;
  const needsDocument = request?.evidenceKind !== "written";
  const [stage, setStage] = useState<"uploading" | "submitting" | null>(null);
  const busy = stage !== null;
  const selectedUpload = useRef<{ file: File; requestId: string; id: string }>(
    null,
  );
  const [received, setReceived] = useState(false);
  const [problem, setProblem] = useState("");
  const [supportOpen, setSupportOpen] = useState(false);
  const underReview = received || request?.status === "submitted";
  const VerificationIcon = underReview ? CheckCircle2 : ShieldAlert;

  useEffect(() => {
    if (initial?.status === "requested")
      toast.warning("Verification for your account is required.", {
        id: "writer-verification-required",
      });
  }, [initial?.status]);

  useEffect(() => {
    if (deadlineReached) refresh();
  }, [deadlineReached, refresh]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request || busy || deadlineReached) return;
    const fields = new FormData(event.currentTarget);
    const input = event.currentTarget.elements.namedItem("document");
    const file = input instanceof HTMLInputElement ? input.files?.[0] : null;
    if (file && file.size > maxWriterVerificationFileBytes) {
      setProblem(`Choose a file up to ${maxWriterVerificationFileMb} MB.`);
      return;
    }
    setStage(file ? "uploading" : "submitting");
    setProblem("");
    try {
      let document: { uploadId: string; name: string } | undefined;
      if (file) {
        const name = file.name.trim();
        const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
        const contentType = writerVerificationFileType(name, header);
        if (!contentType)
          throw new Error("Choose a valid PDF, JPEG or PNG file.");
        if (
          selectedUpload.current?.file !== file ||
          selectedUpload.current.requestId !== request.id
        ) {
          selectedUpload.current = {
            file,
            requestId: request.id,
            id: crypto.randomUUID(),
          };
        }
        const uploadId = selectedUpload.current.id;
        await uploadWriterFile(
          {
            bucket: writerVerificationBucket,
            path: `${request.id}/${uploadId}`,
            cacheControl: "0",
          },
          file.slice(0, file.size, contentType),
          contentType,
        );
        document = { uploadId, name };
      }
      setStage("submitting");
      await submitWriterVerification({
        data: {
          id: request.id,
          note: String(fields.get("note") ?? ""),
          document,
        },
      });
      setReceived(true);
      refresh();
    } catch (error) {
      if (!handlePortalSessionError(error))
        setProblem(
          error instanceof Error && !error.message.startsWith("Failed query:")
            ? error.message
            : "Support hasn’t received your submission yet. Please try again.",
        );
      refresh();
    } finally {
      setStage(null);
    }
  }

  return (
    <div className="ww-workspace min-h-dvh flex flex-col">
      <header className="bg-[#151e3b] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-4 sm:px-7">
          <WriterBrand href="/verification" />
          <SignOut />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-5 py-8 sm:py-12">
        <section
          className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm"
          aria-labelledby="verification-heading"
        >
          <div
            className={
              "flex items-start gap-4 px-5 py-6 sm:px-8 " +
              (underReview
                ? "bg-emerald-50 text-emerald-950"
                : "bg-amber-50 text-amber-950")
            }
            role={underReview ? "status" : "alert"}
          >
            <VerificationIcon
              className="mt-0.5 size-6 shrink-0"
              aria-hidden="true"
            />
            <div>
              <h1
                id="verification-heading"
                className="font-sans text-xl font-bold sm:text-2xl"
              >
                {underReview
                  ? "Verification under review"
                  : "Verification for your account is required"}
              </h1>
              <p className="mt-1 text-sm">
                {underReview
                  ? "Support received your submission. Reviews usually take up to 24 hours."
                  : "Support has paused your workspace access while they review your account."}
              </p>
            </div>
          </div>
          <div className="space-y-5 p-5 sm:p-8">
            {request && (
              <>
                <dl className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-600">Reason</dt>
                    <dd className="mt-1 font-semibold text-slate-950">
                      {writerVerificationReasonLabels[request.reason]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-600">Deadline</dt>
                    <dd className="mt-1 font-semibold text-slate-950">
                      <LocalTime at={request.deadline} />
                    </dd>
                    {awaitingSubmission && !received && remaining !== null && (
                      <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-900">
                        <Clock className="size-3" aria-hidden="true" />
                        {remaining > 0
                          ? formatWriterDeadlineDistance(remaining) +
                            " remaining"
                          : "Deadline passed"}
                      </span>
                    )}
                  </div>
                </dl>
                <div className="space-y-2 text-sm">
                  <h2 className="font-sans font-bold text-slate-950">
                    What Support requested
                  </h2>
                  <p className="font-semibold text-indigo-900">
                    {writerVerificationEvidenceLabels[request.evidenceKind]}
                  </p>
                  <p className="wrap-anywhere whitespace-pre-wrap leading-relaxed text-slate-700">
                    {request.instructions}
                  </p>
                </div>
                {!underReview && (
                  <form onSubmit={submit} className="space-y-4 border-t pt-4">
                    <p className="text-sm text-slate-700">
                      Submit the requested information by the deadline to avoid
                      an automatic account block.
                    </p>
                    {needsDocument && (
                      <label className="grid gap-1.5 text-sm font-medium">
                        Verification document
                        <Input
                          name="document"
                          type="file"
                          accept={writerVerificationFileAccept}
                          required
                          disabled={deadlineReached || busy}
                        />
                        <span className="text-xs font-normal text-slate-600">
                          PDF, JPEG or PNG up to {maxWriterVerificationFileMb}{" "}
                          MB. Stored privately for Support.
                        </span>
                      </label>
                    )}
                    <label className="grid gap-1.5 text-sm font-medium">
                      {needsDocument
                        ? "Note to Support (optional)"
                        : "Your response"}
                      <Textarea
                        name="note"
                        rows={4}
                        maxLength={2000}
                        required={!needsDocument}
                        disabled={deadlineReached || busy}
                      />
                    </label>
                    {problem && (
                      <p role="alert" className="text-sm text-red-700">
                        {problem}
                      </p>
                    )}
                    <Button
                      type="submit"
                      disabled={deadlineReached || busy}
                      className="bg-indigo-700 text-white hover:bg-indigo-800"
                    >
                      <FileUp aria-hidden="true" />
                      {stage === "uploading"
                        ? "Uploading…"
                        : stage === "submitting"
                          ? "Submitting…"
                          : "Submit for verification"}
                    </Button>
                  </form>
                )}
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-700">
                Verification status couldn’t refresh.{" "}
                <button type="button" className="underline" onClick={refresh}>
                  Try again
                </button>
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
              <p className="text-sm text-slate-600">
                Need help with this request?
              </p>
              <Button
                variant="outline"
                onClick={() => setSupportOpen(!supportOpen)}
                aria-expanded={supportOpen}
              >
                <Headphones aria-hidden="true" /> Contact Support
              </Button>
            </div>
          </div>
        </section>
        <WriterVerificationCenter
          key={request?.id + (underReview ? ":submitted" : ":requested")}
        />
      </main>
      <WriterCopyright />
      <WriterSupportWidget
        open={supportOpen}
        onOpenChange={setSupportOpen}
        scope="account-verification"
      />
    </div>
  );
}
