import { ShieldCheck } from "lucide-react";
import { LocalTime } from "@/components/local-time";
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
import { listMyWriterVerifications } from "@/lib/writer-verification.functions";
import {
  writerVerificationEvidenceLabels,
  writerVerificationReasonLabels,
} from "@/lib/writer-verification";
import { useInboxData } from "@/lib/use-inbox-data";

type VerificationEntry = Awaited<
  ReturnType<typeof listMyWriterVerifications>
>[number];

const statusPills = {
  requested: [
    "Awaiting response",
    "border-slate-200 bg-slate-100 text-slate-800",
  ],
  submitted: ["Under review", "border-amber-200 bg-amber-50 text-amber-950"],
  cleared: ["Approved", "border-emerald-200 bg-emerald-50 text-emerald-900"],
  blocked: ["Not accepted", "border-rose-200 bg-rose-50 text-rose-900"],
  expired: ["Deadline missed", "border-rose-200 bg-rose-50 text-rose-900"],
} as const;

export function VerificationStatusBadge({
  entry,
}: {
  entry: VerificationEntry;
}) {
  const [label, color] =
    entry.status === "cleared" && !entry.submitted
      ? ["Request closed", statusPills.requested[1]]
      : statusPills[entry.status];
  return (
    <Badge variant="outline" className={color}>
      {label}
    </Badge>
  );
}

export function VerificationHistoryTable({
  entries,
  onSelect,
  selectedId,
}: {
  entries: VerificationEntry[];
  onSelect?: (id: string) => void;
  selectedId?: string;
}) {
  return (
    <Table
      className="min-w-[31rem]"
      containerProps={{
        className: "rounded-xl border border-slate-200",
        role: "region",
        "aria-label": "Verification history",
        tabIndex: 0,
      }}
    >
      <TableHeader className="bg-indigo-50/60">
        <TableRow>
          <TableHead scope="col" className="pl-4">
            Requirement
          </TableHead>
          <TableHead scope="col">Date requested</TableHead>
          <TableHead scope="col">Date submitted</TableHead>
          <TableHead scope="col">Status</TableHead>
          {onSelect && <TableHead scope="col">Details</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry) => (
          <TableRow
            key={entry.id}
            data-state={entry.id === selectedId ? "selected" : undefined}
          >
            <TableCell className="min-w-36 whitespace-normal py-3 pl-4">
              <p className="font-medium">
                {writerVerificationReasonLabels[entry.reason]}
              </p>
              <p className="text-xs text-slate-600">
                {writerVerificationEvidenceLabels[entry.evidenceKind]}
              </p>
            </TableCell>
            <TableCell className="text-xs tabular-nums text-slate-700">
              <LocalTime at={entry.requested} />
            </TableCell>
            <TableCell className="text-xs tabular-nums text-slate-700">
              {entry.submitted ? <LocalTime at={entry.submitted} /> : "—"}
            </TableCell>
            <TableCell>
              <VerificationStatusBadge entry={entry} />
            </TableCell>
            {onSelect && (
              <TableCell className="pr-3">
                <Button
                  type="button"
                  size="sm"
                  variant={entry.id === selectedId ? "secondary" : "ghost"}
                  aria-pressed={entry.id === selectedId}
                  onClick={() => onSelect(entry.id)}
                >
                  View
                  <span className="sr-only">
                    {" "}
                    {writerVerificationReasonLabels[entry.reason]} request
                  </span>
                </Button>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function WriterVerificationCenter() {
  const { data, error, refresh } = useInboxData(
    listMyWriterVerifications,
    15_000,
  );

  return (
    <section
      aria-labelledby="writer-verification-center"
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <h2
        id="writer-verification-center"
        className="flex items-center gap-2 font-sans text-lg font-bold"
      >
        <ShieldCheck aria-hidden="true" className="size-5 text-indigo-700" />
        Verification Center
      </h2>
      {error && (
        <p role="alert" className="text-sm text-red-800">
          Verification history couldn’t load.{" "}
          <button type="button" className="underline" onClick={refresh}>
            Try again
          </button>
        </p>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-slate-600">
          Loading verification history…
        </p>
      )}
      {data &&
        (data.length ? (
          <VerificationHistoryTable entries={data} />
        ) : (
          <p className="rounded-xl border border-dashed bg-slate-50 p-4 text-sm text-slate-600">
            Support hasn’t requested verification for your account yet.
          </p>
        ))}
    </section>
  );
}
