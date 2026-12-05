import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function EndChat({ onEnd }: { onEnd: () => Promise<unknown> | void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function end() {
    setBusy(true);
    setError(false);
    try {
      await onEnd();
      setOpen(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) {
          setError(false);
          setOpen(next);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" type="button">
          End chat
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>End this chat?</DialogTitle>
          <DialogDescription>
            You can start a new conversation anytime.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            The chat couldn’t be ended. Try again.
          </p>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" type="button" disabled={busy}>
              Keep chatting
            </Button>
          </DialogClose>
          <Button
            variant="destructive"
            type="button"
            disabled={busy}
            onClick={() => void end()}
          >
            {busy ? "Ending…" : "End conversation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
