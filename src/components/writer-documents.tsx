import { ArrowDownToLine } from "lucide-react";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/orders";
import { writerFileLabels, type WriterFileKind } from "@/lib/writers";

export function WriterDocuments({
  label,
  files,
  onStage,
  busy = false,
}: {
  label: string;
  files: Array<{
    id: string;
    name: string;
    kind: WriterFileKind;
    size: number;
    at: string;
    writer?: string;
  }>;
  onStage?: (file: { id: string; kind: WriterFileKind }) => void;
  busy?: boolean;
}) {
  return (
    <section className="space-y-2" aria-label={label}>
      <h4 className="text-sm font-semibold">{label}</h4>
      {files.length === 0 && (
        <p className="text-sm text-muted-foreground">No files submitted yet.</p>
      )}
      {files.map((file) => (
        <div
          key={file.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-3 text-sm"
        >
          <div className="min-w-0">
            <p className="break-all font-medium">{file.name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {writerFileLabels[file.kind]} · {formatBytes(file.size)} ·{" "}
              <LocalTime at={file.at} />
              {file.writer && " · " + file.writer}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" asChild>
              <a href={"/api/writer-files/" + file.id}>
                <ArrowDownToLine /> Download
              </a>
            </Button>
            {onStage && (
              <Button
                size="sm"
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => onStage(file)}
              >
                {file.kind === "final"
                  ? "Prepare final copy"
                  : file.kind === "draft"
                    ? "Share draft"
                    : "Share material"}
              </Button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
