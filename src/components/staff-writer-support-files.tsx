import { useState, type FormEvent } from "react";
import { FileUp, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SupportFileList } from "@/components/writer-support-files";
import type { ChatAttachmentDraft } from "@/lib/chat-message";
import { uploadPrivateWriterFile } from "@/lib/writer-file-upload";
import {
  checkWriterPrivateFile,
  writerChatFormats,
  writerFileAccept,
  writerSupportFileKinds,
  writerSupportFileLabels,
  type WriterSupportFileKind,
  type WriterSupportFileView,
} from "@/lib/writer-private-files";
import { shareWriterSupportFile } from "@/lib/writers.functions";

export function StaffWriterSupportFiles({
  assignmentId,
  files,
  filesVisibleToWriter,
  onShared,
}: {
  assignmentId?: string;
  files: WriterSupportFileView[];
  filesVisibleToWriter: boolean;
  onShared: () => void;
}) {
  const [draft, setDraft] = useState<ChatAttachmentDraft>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !assignmentId || !draft) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setProblem("");
    setNotice("");
    try {
      const file = await uploadPrivateWriterFile(
        assignmentId,
        "support",
        draft,
        writerChatFormats,
      );
      await shareWriterSupportFile({
        data: {
          assignmentId,
          file,
          kind: fields.get("kind") as WriterSupportFileKind,
          note: String(fields.get("note") ?? ""),
        },
      });
      form.reset();
      setDraft(undefined);
      setNotice(
        filesVisibleToWriter
          ? "File shared with the writer."
          : "File saved. It will appear if the order returns for revision.",
      );
      onShared();
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "The file couldn’t be shared. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 sm:p-4"
      aria-label="Support Files"
    >
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <FolderOpen className="size-4 text-indigo-700" aria-hidden="true" />{" "}
        Support Files
      </h4>
      <SupportFileList files={files} showRecipient />
      {assignmentId && (
        <details className="rounded-lg border bg-card">
          <summary className="cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold text-indigo-900">
            Share a file with the writer
          </summary>
          <form className="space-y-3 border-t p-3" onSubmit={submit}>
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                Report type
                <select
                  name="kind"
                  required
                  disabled={busy}
                  className="h-9 rounded-md border bg-background px-2"
                >
                  {writerSupportFileKinds.map((kind) => (
                    <option value={kind} key={kind}>
                      {writerSupportFileLabels[kind]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm font-medium">
                File · up to 20 MB
                <Input
                  type="file"
                  accept={writerFileAccept(writerChatFormats)}
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    setNotice("");
                    const valid =
                      file && checkWriterPrivateFile(file, writerChatFormats);
                    setDraft(
                      valid ? { id: crypto.randomUUID(), file } : undefined,
                    );
                    setProblem(
                      file && !valid
                        ? "Choose a PDF, DOCX, image, or text file up to 20 MB."
                        : "",
                    );
                  }}
                />
              </label>
            </div>
            <label className="grid gap-1 text-sm font-medium">
              Note or revision instructions (optional)
              <Textarea name="note" rows={2} maxLength={2000} disabled={busy} />
            </label>
            {!filesVisibleToWriter && (
              <p className="text-sm text-muted-foreground">
                Shared files become available to the writer if the order returns
                for revision.
              </p>
            )}
            {problem && (
              <p role="alert" className="text-sm text-destructive">
                {problem}
              </p>
            )}
            {notice && (
              <p role="status" className="text-sm font-medium text-emerald-800">
                {notice}
              </p>
            )}
            <Button type="submit" size="sm" disabled={busy || !draft}>
              <FileUp aria-hidden="true" /> {busy ? "Sharing…" : "Share file"}
            </Button>
          </form>
        </details>
      )}
    </section>
  );
}
