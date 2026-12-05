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

export function RemoveFromPortal({
  item,
  name,
  onRemove,
}: {
  item: "file" | "message" | "announcement";
  name?: string;
  onRemove: () => Promise<unknown>;
}) {
  const verb = item === "announcement" ? "Delete" : "Remove";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onRemove();
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setFailed(false);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          type="button"
          aria-label={name ? `${verb} ${name}` : undefined}
        >
          {verb} {item}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            {verb} this {item}?
          </DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {item === "announcement"
              ? `“${name}” will be removed from writer dashboards.`
              : name
                ? `${name} will be removed from this order.`
                : "This reply will be removed for everyone in this conversation."}
          </DialogDescription>
        </DialogHeader>
        {failed && (
          <p className="text-sm text-destructive" role="alert">
            Couldn’t {verb.toLowerCase()} this {item}. Try again.
          </p>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" type="button" disabled={busy}>
              Keep {item}
            </Button>
          </DialogClose>
          <Button
            variant="destructive"
            type="button"
            disabled={busy}
            onClick={() => void remove()}
          >
            {busy
              ? verb === "Delete"
                ? "Deleting…"
                : "Removing…"
              : `${verb} ${item}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
