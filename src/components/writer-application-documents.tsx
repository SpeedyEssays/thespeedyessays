import { FileCheck2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useInboxData } from "@/lib/use-inbox-data";
import { formatBytes } from "@/lib/orders";
import { getMyApprovedWriterDocuments } from "@/lib/writer-assessment.functions";
import {
  writerApplicationKinds,
  writerApplicationLabels,
  writerIdentityLabels,
  type WriterApplicationDocument,
} from "@/lib/writer-application";

export function WriterApplicationDocumentList({
  documents,
  approved = false,
}: {
  documents: readonly WriterApplicationDocument[];
  approved?: boolean;
}) {
  return (
    <ul className="divide-y rounded-xl border bg-white">
      {writerApplicationKinds.flatMap((kind) => {
        const document = documents.find((item) => item.kind === kind);
        if (!document) return [];
        const title = document.identityKind
          ? writerIdentityLabels[document.identityKind]
          : writerApplicationLabels[kind];
        return (
          <li
            key={document.id}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
          >
            <div className="min-w-0">
              <p className="font-semibold">{title}</p>
              <p className="wrap-anywhere text-slate-600">
                {document.name} · {formatBytes(document.size)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {approved && (
                <Badge className="bg-emerald-100 text-emerald-900">
                  Approved
                </Badge>
              )}
              <a
                href={"/api/writer-private-files/application-" + document.id}
                className="rounded font-medium text-indigo-800 underline underline-offset-4"
                download
              >
                Download {title}
              </a>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ApprovedWriterApplicationDocuments() {
  const { data, error, refresh } = useInboxData(
    getMyApprovedWriterDocuments,
    60_000,
  );
  return (
    <section
      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      aria-labelledby="writer-approved-documents"
    >
      <h2
        id="writer-approved-documents"
        className="flex items-center gap-2 font-sans text-lg font-bold"
      >
        <FileCheck2 className="size-5 text-indigo-700" aria-hidden="true" />{" "}
        Application documents
      </h2>
      {error && (
        <p role="status" className="text-sm text-slate-700">
          Documents couldn’t load.{" "}
          <button type="button" onClick={refresh} className="underline">
            Try again
          </button>
        </p>
      )}
      {!error && data === null && (
        <p role="status" className="text-sm text-slate-600">
          Loading documents…
        </p>
      )}
      {data?.length === 0 && (
        <p className="text-sm text-slate-600">
          No application documents on file.
        </p>
      )}
      {Boolean(data?.length) && data && (
        <ul className="divide-y rounded-xl border bg-white">
          {data.map(({ kind }) => (
            <li key={kind} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="font-semibold">{writerApplicationLabels[kind]}</span>
              <Badge className="bg-emerald-100 text-emerald-900">Approved</Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
