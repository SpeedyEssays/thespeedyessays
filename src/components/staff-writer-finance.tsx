import { type FormEvent, useCallback, useState } from "react";
import { Wallet } from "lucide-react";
import { toast } from "sonner";
import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatUSD } from "@/lib/pricing";
import { useInboxData } from "@/lib/use-inbox-data";
import { parseUSDCents } from "@/lib/wallet";
import {
  formatWriterPaymentDate,
  writerFinanceLabels,
  writerFineCap,
  writerFineRules,
  writerPayoutStatusLabels,
  type WriterFineRule,
} from "@/lib/writer-finance";
import {
  addWriterOrderAdjustment,
  getWriterOrderFinancials,
  listWriterPaymentRequests,
  reverseWriterOrderFine,
  reviewWriterPaymentRequest,
} from "@/lib/writer-finance.functions";
import { writerDisplayId, writerPayoutLabels } from "@/lib/writers";

type Request = Awaited<ReturnType<typeof listWriterPaymentRequests>>[number];
type Adjustment = Awaited<
  ReturnType<typeof getWriterOrderFinancials>
>["entries"][number];
const money = (cents: number) => formatUSD(cents / 100);

export function StaffWriterPaymentRequests() {
  const { data, error, refresh } = useInboxData(
    listWriterPaymentRequests,
    15_000,
  );
  const [selection, setSelection] = useState<{
    request: Request;
    status: "sent" | "declined";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || busy) return;
    const resolution = String(
      new FormData(event.currentTarget).get("resolution") ?? "",
    );
    setBusy(true);
    setProblem("");
    try {
      await reviewWriterPaymentRequest({
        data: {
          id: selection.request.id,
          status: selection.status,
          resolution,
        },
      });
      toast.success(
        selection.status === "sent"
          ? "Payment marked sent."
          : "Request declined and amount returned to the writer’s balance.",
      );
      setSelection(null);
      refresh();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t update the payment request.",
      );
    } finally {
      setBusy(false);
    }
  }

  function select(request: Request, status: "sent" | "declined") {
    setSelection({ request, status });
    setProblem("");
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h3 className="font-sans text-lg font-semibold">
        Writer payment requests
      </h3>
      <p className="text-sm text-muted-foreground">
        Send the payment through the confirmed provider, then record its
        transaction reference here.
      </p>
      {error && (
        <p className="text-sm text-destructive" role="status">
          Couldn’t load payment requests.
        </p>
      )}
      {!data && !error && (
        <p className="text-sm text-muted-foreground" role="status">
          Loading payment requests…
        </p>
      )}
      {data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No writer payment requests yet.
        </p>
      )}
      {!!data?.length && (
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Writer</TableHead>
                <TableHead>Payout account</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Requested</TableHead>
                <TableHead>Estimated arrival</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((request) => (
                <TableRow key={request.id}>
                  <TableCell>
                    <strong>{request.writer}</strong>
                    <p className="text-xs text-muted-foreground">
                      {writerDisplayId(request.writerNumber)}
                    </p>
                  </TableCell>
                  <TableCell className="max-w-56 wrap-anywhere whitespace-normal">
                    {writerPayoutLabels[request.method]}
                    <p className="text-xs text-muted-foreground">
                      {request.email}
                    </p>
                  </TableCell>
                  <TableCell className="font-semibold tabular-nums">
                    {money(request.amountCents)}
                  </TableCell>
                  <TableCell>
                    <LocalTime at={request.requestedAt} />
                  </TableCell>
                  <TableCell>
                    {request.status === "declined"
                      ? "—"
                      : formatWriterPaymentDate(request.expectedOn)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {writerPayoutStatusLabels[request.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {request.status === "requested" ? (
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => select(request, "sent")}
                        >
                          Record payment sent
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => select(request, "declined")}
                        >
                          Decline
                        </Button>
                      </div>
                    ) : (
                      <div className="max-w-60 wrap-anywhere whitespace-normal">
                        <p>{request.resolution}</p>
                        {request.reviewedAt && (
                          <LocalTime
                            at={request.reviewedAt}
                            className="text-xs text-muted-foreground"
                          />
                        )}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog
        open={Boolean(selection)}
        onOpenChange={(open) => {
          if (!open && !busy) setSelection(null);
        }}
      >
        {selection && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {selection.status === "sent"
                  ? "Record a sent payment"
                  : "Decline and return funds"}
              </DialogTitle>
              <DialogDescription>
                {money(selection.request.amountCents)} to{" "}
                {selection.request.writer} via{" "}
                {writerPayoutLabels[selection.request.method]} (
                {selection.request.email})
              </DialogDescription>
            </DialogHeader>
            <form className="space-y-3" onSubmit={review}>
              <label className="grid gap-1.5 text-sm font-semibold">
                {selection.status === "sent"
                  ? "Provider transaction reference"
                  : "Reason for declining"}
                <Input
                  name="resolution"
                  required
                  minLength={5}
                  maxLength={1000}
                />
              </label>
              {problem && (
                <p className="text-sm text-destructive" role="alert">
                  {problem}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setSelection(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {selection.status === "sent"
                    ? "Save sent payment"
                    : "Decline and return funds"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

export function StaffWriterAdjustments({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  const load = useCallback(
    () => getWriterOrderFinancials({ data: { code } }),
    [code],
  );
  const { data, error, refresh } = useInboxData(load, 20_000, open);

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Wallet aria-hidden="true" /> Writer finances
      </Button>
      {open && (
        <>
          {error && (
            <p className="text-sm text-destructive" role="status">
              Couldn’t load this order’s writer finances.
            </p>
          )}
          {!data && !error && (
            <p className="text-sm text-muted-foreground" role="status">
              Loading writer finances…
            </p>
          )}
          {data && (
            <StaffAdjustmentPanel code={code} data={data} refresh={refresh} />
          )}
        </>
      )}
    </section>
  );
}

function StaffAdjustmentPanel({
  code,
  data,
  refresh,
}: {
  code: string;
  data: Awaited<ReturnType<typeof getWriterOrderFinancials>>;
  refresh: () => void;
}) {
  const [writerId, setWriterId] = useState("");
  const [kind, setKind] = useState<"fine" | "bonus">("fine");
  const [rule, setRule] = useState<WriterFineRule>("late");
  const [change, setChange] = useState<
    Parameters<typeof addWriterOrderAdjustment>[0]["data"] | null
  >(null);
  const [reversing, setReversing] = useState<Adjustment | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [formVersion, setFormVersion] = useState(0);
  const writer =
    data.writers.find((candidate) => candidate.id === writerId) ??
    data.writers[0];
  const max = writer
    ? Math.max(
        0,
        Math.min(
          writerFineCap(rule, writer.price, data.refundedCents),
          writer.price - writer.charged,
        ),
      )
    : 0;
  const reversed = new Set(data.entries.map((entry) => entry.reversesId));

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!writer) return;
    const form = new FormData(event.currentTarget);
    const amountCents = parseUSDCents(String(form.get("amount") ?? ""));
    const reason = String(form.get("reason") ?? "").trim();
    if (
      amountCents === null ||
      amountCents <= 0 ||
      (kind === "fine" && amountCents > max)
    ) {
      setProblem(
        kind === "fine"
          ? "Enter a fine within the allowed limit."
          : "Enter a positive bonus amount.",
      );
      return;
    }
    if (reason.length < 5) {
      setProblem("Enter a short reason for this transaction.");
      return;
    }
    setProblem("");
    const input = {
      code,
      id: crypto.randomUUID(),
      assignmentId: writer.id,
      amountCents,
      reason,
    };
    setChange(kind === "fine" ? { ...input, kind, rule } : { ...input, kind });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      if (change) await addWriterOrderAdjustment({ data: change });
      if (reversing)
        await reverseWriterOrderFine({
          data: {
            code,
            fineId: reversing.id,
            reason: String(
              new FormData(event.currentTarget).get("reversal") ?? "",
            ),
          },
        });
      toast.success(
        reversing
          ? "Fine reversed. The writer’s balance was credited."
          : change?.kind === "fine"
            ? "Fine recorded on the writer’s statement."
            : "Bonus credited.",
      );
      setChange(null);
      setReversing(null);
      setFormVersion((value) => value + 1);
      refresh();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t save this adjustment.",
      );
    } finally {
      setBusy(false);
    }
  }

  const open = Boolean(change || reversing);
  return (
    <div className="space-y-4">
      {writer ? (
        <form
          key={formVersion}
          className="space-y-3 rounded-lg border bg-muted/30 p-3"
          onSubmit={prepare}
        >
          <h4 className="font-sans font-semibold">Record a fine or bonus</h4>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">
              Writer
              <select
                className="h-9 min-w-0 rounded-md border bg-card px-2 font-normal"
                value={writer.id}
                onChange={(event) => setWriterId(event.target.value)}
              >
                {data.writers.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name} · {writerDisplayId(candidate.writerNumber)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Transaction
              <select
                className="h-9 rounded-md border bg-card px-2 font-normal"
                value={kind}
                onChange={(event) =>
                  setKind(event.target.value as "fine" | "bonus")
                }
              >
                <option value="fine">Fine</option>
                <option value="bonus">Bonus</option>
              </select>
            </label>
            {kind === "fine" && (
              <label className="grid gap-1 text-sm font-semibold">
                Policy reason
                <select
                  className="h-9 min-w-0 rounded-md border bg-card px-2 font-normal"
                  value={rule}
                  onChange={(event) =>
                    setRule(event.target.value as WriterFineRule)
                  }
                >
                  {Object.entries(writerFineRules).map(([value, item]) => (
                    <option key={value} value={value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="grid gap-1 text-sm font-semibold">
              Amount in USD
              <Input required name="amount" inputMode="decimal" />
            </label>
          </div>
          {kind === "fine" && (
            <p className="text-sm text-muted-foreground">
              Remaining limit for this reason {money(max)}.{" "}
              {writerFineRules[rule].help}
            </p>
          )}
          <label className="grid gap-1 text-sm font-semibold">
            Reason shown to the writer
            <Textarea
              name="reason"
              required
              minLength={5}
              maxLength={1000}
              rows={2}
            />
          </label>
          {problem && !open && (
            <p className="text-sm text-destructive" role="alert">
              {problem}
            </p>
          )}
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={kind === "fine" && max === 0}
          >
            Review {kind}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          A writer must accept this order before you can record a fine or bonus.
        </p>
      )}
      {!!data.entries.length && (
        <div className="space-y-2">
          <h4 className="font-sans text-sm font-semibold">
            Financial activity
          </h4>
          {data.entries.map((entry) => (
            <article
              key={entry.id}
              className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm"
            >
              <div className="min-w-0">
                <p className="font-semibold">
                  {entry.writer} · {writerFinanceLabels[entry.kind]} ·{" "}
                  {money(entry.cents)}
                </p>
                <p className="wrap-anywhere text-muted-foreground">
                  {entry.reason}
                </p>
                <LocalTime
                  at={entry.createdAt}
                  className="text-xs text-muted-foreground"
                />
              </div>
              {entry.kind === "fine" && !reversed.has(entry.id) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setProblem("");
                    setReversing(entry);
                  }}
                >
                  Reverse fine
                </Button>
              )}
            </article>
          ))}
        </div>
      )}
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !busy) {
            setChange(null);
            setReversing(null);
            setProblem("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reversing
                ? "Reverse this fine?"
                : change?.kind === "fine"
                  ? "Confirm fine"
                  : "Confirm bonus"}
            </DialogTitle>
            <DialogDescription>
              {reversing
                ? "Credit " +
                  money(-reversing.cents) +
                  " to " +
                  reversing.writer +
                  "."
                : change
                  ? money(change.amountCents) +
                    " " +
                    change.kind +
                    " for " +
                    (data.writers.find(
                      (item) => item.id === change.assignmentId,
                    )?.name ?? "the selected writer") +
                    " on " +
                    code +
                    "."
                  : ""}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={save}>
            {reversing && (
              <label className="grid gap-1.5 text-sm font-semibold">
                Reason for reversal
                <Textarea
                  required
                  minLength={5}
                  maxLength={1000}
                  name="reversal"
                />
              </label>
            )}
            {change?.kind === "fine" && (
              <p className="text-sm text-muted-foreground">
                Confirm that the writer’s agreement and applicable rules permit
                this deduction.
              </p>
            )}
            {problem && (
              <p className="text-sm text-destructive" role="alert">
                {problem}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setChange(null);
                  setReversing(null);
                  setProblem("");
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busy}
                variant={change?.kind === "fine" ? "destructive" : "default"}
              >
                {busy
                  ? "Saving…"
                  : reversing
                    ? "Reverse fine"
                    : "Record " + change?.kind}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
