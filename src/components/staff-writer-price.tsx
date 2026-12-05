import { useRef, useState, type FormEvent } from "react";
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
import { increaseWriterPrice } from "@/lib/writers.functions";

export function StaffWriterPrice({
  assignmentId,
  currentCents,
  onSaved,
}: {
  assignmentId: string;
  currentCents: number;
  onSaved: (priceCents: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const request = useRef<{ cents: number; id: string } | null>(null);
  const cents = parseUSDCents(amount);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cents || busy) return;
    if (request.current?.cents !== cents)
      request.current = { cents, id: crypto.randomUUID() };
    setBusy(true);
    setProblem("");
    try {
      const { feeCents } = await increaseWriterPrice({
        data: {
          assignmentId,
          amountCents: cents,
          requestId: request.current.id,
        },
      });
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
    <Dialog open={open} onOpenChange={(value) => !busy && setOpen(value)}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          Increase writer price
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Increase writer price</DialogTitle>
          <DialogDescription>
            Enter the amount you agreed to add to the writer’s price.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void save(event)}>
          <div className="space-y-2">
            <Label htmlFor="writer-price-increase">Amount to add (USD)</Label>
            <Input
              id="writer-price-increase"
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
                {formatUSD((currentCents + (cents ?? 0)) / 100)}
              </dd>
            </div>
          </dl>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={!cents || busy}>
              {busy ? "Saving…" : "Confirm increase"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
