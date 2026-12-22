import { useState, type FormEvent } from "react";
import { CheckCircle2, FileCheck2, LockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ChatAttachmentDraft } from "@/lib/chat-message";
import { uploadPrivateWriterFile } from "@/lib/writer-file-upload";
import type { advanceWriterAssessment } from "@/lib/writer-assessment.functions";
import {
  hasRequiredWriterDocuments,
  writerApplicationFormats,
  writerApplicationKinds,
  writerApplicationLabels,
  writerIdentityLabels,
  type WriterApplicationKind,
  type WriterIdentityKind,
} from "@/lib/writer-application";
import {
  checkWriterPrivateFile,
  writerFileAccept,
} from "@/lib/writer-private-files";

type Action = Extract<
  Parameters<typeof advanceWriterAssessment>[0]["data"],
  { action: "submit-documents" }
>;
const documentGuidance: Record<WriterApplicationKind, string> = {
  identity:
    "Upload a clear copy of your current, valid ID. For a card, include both sides in one file.",
  qualification:
    "Upload the official degree certificate or diploma issued by your school, college, or university. Make sure your name, the institution, and the qualification title are readable.",
  apa: "Choose a piece of your own writing that uses APA citations and references.",
  mla: "Choose a separate piece that uses MLA citations and a Works Cited page.",
  chicago: "Upload a Chicago-style sample. You can add a Harvard sample too.",
  harvard:
    "Upload a Harvard-style sample if you’re using Harvard as your third style or want to include both.",
};

export function WriterApplicationDocumentsStep({
  applicantId,
  invited,
  submit,
}: {
  applicantId: string;
  invited: boolean;
  submit: (action: Action) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState<
    Partial<Record<WriterApplicationKind, ChatAttachmentDraft>>
  >({});
  const [identityKind, setIdentityKind] = useState<WriterIdentityKind | "">("");
  const [identityValid, setIdentityValid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [problem, setProblem] = useState("");
  const kinds = writerApplicationKinds.filter((kind) => selected[kind]);
  const ready =
    identityKind !== "" && identityValid && hasRequiredWriterDocuments(kinds);

  function select(kind: WriterApplicationKind, file?: File) {
    setProblem("");
    const valid =
      file && checkWriterPrivateFile(file, writerApplicationFormats(kind));
    setSelected((previous) => ({
      ...previous,
      [kind]: valid ? { file, id: crypto.randomUUID() } : undefined,
    }));
    if (kind === "identity") setIdentityValid(false);
    if (file && !valid)
      setProblem(
        "Choose " +
          (kind === "identity" || kind === "qualification"
            ? "a PDF, JPEG, PNG, or WebP image"
            : "a PDF or DOCX file") +
          " up to 20 MB.",
      );
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setProblem("");
    try {
      const documents: Action["documents"] = [];
      for (const kind of kinds) {
        const draft = selected[kind];
        if (!draft) continue;
        setProgress(
          "Uploading " +
            writerApplicationLabels[kind] +
            " (" +
            (documents.length + 1) +
            " of " +
            kinds.length +
            ")…",
        );
        const stored = await uploadPrivateWriterFile(
          applicantId,
          "application",
          draft,
          writerApplicationFormats(kind),
        );
        documents.push({ ...stored, kind });
      }
      setProgress("Submitting your application…");
      await submit({
        action: "submit-documents",
        identityKind,
        identityValid: true,
        documents,
      });
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "The files could not upload. Try again.",
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  function documentField(kind: WriterApplicationKind) {
    return (
      <label
        key={kind}
        className="grid gap-2 rounded-xl border border-indigo-100 bg-white p-4 text-sm"
      >
        <span className="flex items-center gap-2 font-semibold">
          {writerApplicationLabels[kind]}
          {selected[kind] && (
            <CheckCircle2
              className="size-4 text-emerald-700"
              aria-label="File selected"
            />
          )}
        </span>
        <span className="leading-6 text-slate-600">
          {documentGuidance[kind]}
        </span>
        <Input
          type="file"
          accept={writerFileAccept(writerApplicationFormats(kind))}
          disabled={busy}
          onChange={(event) => select(kind, event.target.files?.[0])}
        />
      </label>
    );
  }

  return (
    <form
      onSubmit={upload}
      className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 shadow-sm sm:p-8"
    >
      <div>
        <Badge className="bg-emerald-100 text-emerald-950">
          {invited ? "Invitation accepted" : "Essay submitted"}
        </Badge>
        <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight">
          Complete your application
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Add your ID, academic qualification, and at least three writing
          samples. Each file can be up to 20 MB.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="space-y-3">
          <label className="grid gap-2 text-sm font-semibold">
            ID type
            <select
              className="h-10 rounded-lg border bg-white px-3 font-normal"
              value={identityKind}
              disabled={busy}
              required
              onChange={(event) => {
                setIdentityKind(event.target.value as WriterIdentityKind | "");
                setIdentityValid(false);
              }}
            >
              <option value="">Choose an ID type</option>
              {Object.entries(writerIdentityLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {documentField("identity")}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={identityValid}
              disabled={busy}
              onChange={(event) => setIdentityValid(event.target.checked)}
              required
              className="mt-1"
            />
            <span>I confirm the ID is valid and current.</span>
          </label>
        </section>
        <div className="sm:pt-0">{documentField("qualification")}</div>
      </div>
      <section
        className="space-y-3"
        aria-labelledby="writer-application-samples"
      >
        <h2
          id="writer-application-samples"
          className="font-sans text-lg font-semibold"
        >
          Writing samples
        </h2>
        <p className="text-sm leading-6 text-slate-700">
          Upload one APA sample, one MLA sample, and one Chicago or Harvard
          sample. Use separate pieces of your own work.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["apa", "mla", "chicago", "harvard"] as const).map(documentField)}
        </div>
      </section>
      <p className="flex items-start gap-2 text-sm text-slate-700">
        <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{" "}
        Your documents are private. Support will review them with your
        application.
      </p>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      {progress && (
        <p role="status" className="text-sm text-indigo-900">
          {progress}
        </p>
      )}
      <Button
        type="submit"
        className="bg-indigo-700 text-white hover:bg-indigo-800"
        disabled={!ready || busy}
      >
        <FileCheck2 aria-hidden="true" />{" "}
        {busy ? "Submitting…" : "Submit for Support review"}
      </Button>
    </form>
  );
}
