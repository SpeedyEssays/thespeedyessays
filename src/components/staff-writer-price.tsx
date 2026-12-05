import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatUSD } from "@/lib/pricing";
import { parseUSDCents } from "@/lib/wallet";
import {
  correctWriterPriceIncrease,
  increaseWriterPrice,
} from "@/lib/writers.functions";

export function StaffWriterPrice({
  assignmentId,
  currentCents,
  increase,
  onSaved,
}: {
  assignmentId: string;
  currentCents: number;
  increase?: { id: string; cents: number };
  onSaved: (priceCents: number) => void;
}) {
  const amountId = useId();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [previousCents, setPreviousCents] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const request = useRef<{ cents: number; id: string } | null>(null);
  const cents =
    increase && /^0+(?:\.0{1,2})?$/.test(amount.trim())
      ? 0
      : parseUSDCents(amount);
  const stale = increase !== undefined && increase.cents !== previousCents;
  const canSave = cents !== null && cents !== previousCents && !busy && !stale;
  const difference = stale || cents === null ? 0 : cents - (previousCents ?? 0);

  function changeOpen(value: boolean) {
    if (busy) return;
    if (value) {
      setProblem("");
      if (increase) {
        setPreviousCents(increase.cents);
        setAmount((increase.cents / 100).toFixed(2));
        request.current = null;
      }
    }
    setOpen(value);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    if (request.current?.cents !== cents)
      request.current = { cents, id: crypto.randomUUID() };
    setBusy(true);
    setProblem("");
    try {
      const data = {
        assignmentId,
        amountCents: cents,
        requestId: request.current.id,
      };
      const { feeCents } =
        increase && previousCents !== null
          ? await correctWriterPriceIncrease({
              data: { ...data, increaseId: increase.id, previousCents },
            })
          : await increaseWriterPrice({ data });
      request.current = null;
      setAmount("");
      setOpen(false);
      onSaved(feeCents);
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "Couldn’t save the writer price. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          {increase ? "Edit increase" : "Increase writer price"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {increase ? "Edit writer price increase" : "Increase writer price"}
          </DialogTitle>
          <DialogDescription>
            {increase
              ? "Enter the amount the increase should have been. Enter $0 to undo it."
              : "Enter the amount you agreed to add to the writer’s price."}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void save(event)}>
          <div className="space-y-2">
            <Label htmlFor={amountId}>
              {increase ? "Corrected increase (USD)" : "Amount to add (USD)"}
            </Label>
            <Input
              id={amountId}
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              disabled={busy}
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                setProblem("");
              }}
            />
          </div>
          <dl className="space-y-2 rounded-lg bg-muted/60 p-3 text-sm">
            <div className="flex justify-between gap-3">
              <dt>Current writer price</dt>
              <dd>{formatUSD(currentCents / 100)}</dd>
            </div>
            <div className="flex justify-between gap-3 font-semibold">
              <dt>New writer price</dt>
              <dd aria-live="polite">
                {formatUSD((currentCents + difference) / 100)}
              </dd>
            </div>
          </dl>
          {(stale || problem) && (
            <p role="alert" className="text-sm text-destructive">
              {stale
                ? "This increase was updated. Reopen the form to edit the latest amount."
                : problem}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={!canSave}>
              {busy
                ? "Saving…"
                : increase
                  ? "Save correction"
                  : "Confirm increase"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
