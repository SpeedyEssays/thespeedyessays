import { useCallback, useId, useState, type FormEvent } from "react";
import { useRouter } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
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
import { Textarea } from "@/components/ui/textarea";
import {
  getOrderEditRequest,
  requestOrderEdit,
  reviewOrderEdit,
  saveCustomerOrderEdit,
} from "@/lib/order-edit.functions";
import { orderLanguageIds, orderLanguages } from "@/lib/order-requirements";
import type { OrderView } from "@/lib/orders";
import { useInboxData } from "@/lib/use-inbox-data";

export function CustomerOrderEditAccess({ order }: { order: OrderView }) {
  const router = useRouter();
  const id = useId();
  const load = useCallback(
    () => getOrderEditRequest({ data: { code: order.code } }),
    [order.code],
  );
  const { data: request, error, refresh } = useInboxData(load, 15000);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const canEdit = request?.state === "granted";
  const pending = request?.state === "pending";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "");
    setBusy(true);
    setProblem("");
    try {
      if (canEdit) {
        const changed = await saveCustomerOrderEdit({
          data: {
            code: order.code,
            requestId: request.id,
            revision: order.detailsRevision,
            topic: value("topic"),
            subject: value("subject"),
            style: value("style"),
            sources: Number(value("sources")),
            language:
              orderLanguageIds.find(
                (language) => language === value("language"),
              ) ?? null,
            instructions: value("instructions"),
          },
        });
        if (!changed.changed) {
          setProblem("Make a change before saving.");
          return;
        }
        toast.success("Order details updated.");
      } else {
        await requestOrderEdit({
          data: { code: order.code, note: value("note") },
        });
        toast.success("Update request sent to support.");
      }
      setOpen(false);
      refresh();
      void router.invalidate();
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "The order could not be updated. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          setProblem("");
          setOpen(next);
        }}
      >
        <DialogTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant={canEdit ? "default" : "outline"}
            disabled={pending}
          >
            <Pencil />{" "}
            {canEdit
              ? "Edit order details"
              : pending
                ? "Update requested"
                : "Request update"}
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {canEdit ? "Edit order details" : "Request an order update"}
            </DialogTitle>
            <DialogDescription>
              {canEdit
                ? "Update the brief in one save. Ask support about changes to the price, deadline or scope."
                : `Ask support to open order ${order.code} for editing.`}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => void submit(event)}
            className="space-y-4"
            key={`${order.detailsRevision}:${request?.id ?? "new"}`}
          >
            {canEdit ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor={`${id}-topic`}>Title</Label>
                  <Input
                    name="topic"
                    id={`${id}-topic`}
                    defaultValue={order.title}
                    minLength={4}
                    maxLength={300}
                    required
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor={`${id}-subject`}>Subject</Label>
                    <Input
                      name="subject"
                      id={`${id}-subject`}
                      defaultValue={order.subject}
                      maxLength={80}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`${id}-style`}>Citation style</Label>
                    <Input
                      name="style"
                      id={`${id}-style`}
                      defaultValue={order.style}
                      maxLength={80}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`${id}-sources`}>Sources</Label>
                    <Input
                      name="sources"
                      id={`${id}-sources`}
                      type="number"
                      min={0}
                      max={100}
                      defaultValue={order.sources}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`${id}-language`}>Language</Label>
                    <select
                      name="language"
                      id={`${id}-language`}
                      className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                      defaultValue={order.language ?? ""}
                    >
                      <option value="">Choose a language</option>
                      {orderLanguageIds.map((language) => (
                        <option key={language} value={language}>
                          {orderLanguages[language]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${id}-instructions`}>Instructions</Label>
                  <Textarea
                    name="instructions"
                    id={`${id}-instructions`}
                    defaultValue={order.instructions}
                    rows={6}
                    maxLength={20000}
                  />
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <Label htmlFor={`${id}-note`}>
                  What would you like to change? (optional)
                </Label>
                <Textarea
                  name="note"
                  id={`${id}-note`}
                  rows={3}
                  maxLength={2000}
                />
              </div>
            )}
            {problem && (
              <p role="alert" className="text-sm text-destructive">
                {problem}
              </p>
            )}
            <DialogFooter>
              <Button disabled={busy}>
                {busy
                  ? "Saving…"
                  : canEdit
                    ? "Save updates"
                    : "Send update request"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {pending && (
        <span className="text-xs text-muted-foreground">
          Waiting for support approval.
        </span>
      )}
      {request?.state === "declined" && (
        <span className="text-xs text-muted-foreground">
          Edit access is closed.
        </span>
      )}
      {error && (
        <span className="text-xs text-muted-foreground">
          Checking update access…
        </span>
      )}
    </div>
  );
}

export function StaffOrderEditAccess({ code }: { code: string }) {
  const load = useCallback(
    () => getOrderEditRequest({ data: { code } }),
    [code],
  );
  const { data: request, error, refresh } = useInboxData(load, 15000);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function decide(decision: "grant" | "decline" | "revoke") {
    if (!request || busy) return;
    setBusy(true);
    setProblem("");
    try {
      await reviewOrderEdit({
        data: { code, requestId: request.id, decision },
      });
      toast.success(
        decision === "grant"
          ? "Customer can now edit this order."
          : "Edit access closed.",
      );
      refresh();
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "The request could not be updated.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">Customer edit access</h3>
      {error && (
        <p role="status" className="text-sm text-muted-foreground">
          Checking edit requests…
        </p>
      )}
      {request?.state === "pending" ? (
        <>
          <p className="text-sm">
            The customer requested permission to edit the brief.
          </p>
          {request.note && (
            <p className="wrap-anywhere whitespace-pre-wrap text-sm text-muted-foreground">
              {request.note}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void decide("grant")}
            >
              Allow editing
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void decide("decline")}
            >
              Decline
            </Button>
          </div>
        </>
      ) : request?.state === "granted" ? (
        <>
          <p className="text-sm">The order is open for one customer update.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void decide("revoke")}
          >
            Close edit access
          </Button>
        </>
      ) : (
        !error && (
          <p className="text-sm text-muted-foreground">
            {request?.state === "applied"
              ? "The customer saved their updates."
              : "No open edit request."}
          </p>
        )
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </section>
  );
}
