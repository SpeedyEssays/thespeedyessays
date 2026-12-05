import { Download } from "lucide-react";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/orders";
import {
  writerSupportFileLabels,
  type WriterSupportFileView,
} from "@/lib/writer-private-files";

export function SupportFileList({
  files,
  showRecipient = false,
}: {
  files: WriterSupportFileView[];
  showRecipient?: boolean;
}) {
  if (!files.length)
    return (
      <p className="text-sm text-muted-foreground">No Support files yet.</p>
    );

  return (
    <ul
      className="divide-y rounded-lg border bg-card"
      aria-label="Files from Support"
    >
      {files.map((file) => (
        <li
          key={file.id}
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
        >
          <div className="min-w-0">
            <p className="wrap-anywhere font-semibold">{file.name}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {writerSupportFileLabels[file.kind]} · {formatBytes(file.size)} ·{" "}
              <LocalTime at={file.at} />
              {showRecipient && " · " + file.writerName}
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <a
              href={"/api/writer-private-files/support-" + file.id}
              aria-label={"Download " + file.name}
            >
              <Download aria-hidden="true" /> Download
            </a>
          </Button>
        </li>
      ))}
    </ul>
  );
}
