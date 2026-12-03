import { useCallback, useState, type FormEvent } from "react";
import { Download, ShieldAlert } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { useInboxData } from "@/lib/use-inbox-data";
import {
  getStaffWriterVerification,
  requestWriterVerification,
  reviewWriterVerification,
} from "@/lib/writer-verification.functions";
import {
  writerVerificationEvidenceKinds,
  writerVerificationEvidenceLabels,
  writerVerificationHours,
  writerVerificationReasonLabels,
  writerVerificationReasons,
  type WriterVerificationEvidenceKind,
  type WriterVerificationReason,
} from "@/lib/writer-verification";

const selectClass = "h-9 w-full rounded-md border bg-background px-2 text-sm";

export function StaffWriterVerificationDialog({
  writerId,
  writerName,
  mode,
  onClose,
  onChange,
}: {
  writerId: string;
  writerName: string;
  mode: "request" | "review";
  onClose: () => void;
  onChange: () => void;
}) {
  const load = useCallback(
    async () => ({
      request: await getStaffWriterVerification({ data: { writerId } }),
    }),
    [writerId],
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const review = useInboxData(load, 8_000, mode === "review");
  const request = review.data?.request;
  const open =
    request?.status === "requested" || request?.status === "submitted";

  async function requestVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblem("");
    try {
      await requestWriterVerification({
        data: {
          writerId,
          reason: form.get("reason") as WriterVerificationReason,
          evidenceKind: form.get(
            "evidenceKind",
          ) as WriterVerificationEvidenceKind,
          hours: Number(
            form.get("hours"),
          ) as (typeof writerVerificationHours)[number],
          instructions: String(form.get("instructions") ?? ""),
        },
      });
      toast.success("Verification requested. Writer access is restricted.");
      onChange();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t request verification.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function decide(outcome: "cleared" | "blocked") {
    if (!request || busy) return;
    setBusy(true);
    setProblem("");
    try {
      await reviewWriterVerification({
        data: { writerId, id: request.id, outcome },
      });
      toast.success(
        outcome === "cleared"
          ? "Writer access restored."
          : "Writer access blocked.",
      );
      onChange();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t update the verification.",
      );
      review.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(show) => {
        if (!show && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === "request"
              ? "Request account verification"
              : "Review account verification"}
          </DialogTitle>
          <DialogDescription>{writerName}</DialogDescription>
        </DialogHeader>
        {mode === "request" ? (
          <form className="space-y-4" onSubmit={requestVerification}>
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
              <ShieldAlert
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              The writer will only have access to the verification form and
              Support tickets. Their account will be blocked if they miss the
              deadline.
            </div>
            <label className="grid gap-1.5 text-sm font-medium">
              Reason
              <select
                name="reason"
                className={selectClass}
                defaultValue="identity"
              >
                {writerVerificationReasons.map((reason) => (
                  <option key={reason} value={reason}>
                    {writerVerificationReasonLabels[reason]}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
              <label className="grid gap-1.5 text-sm font-medium">
                What the writer should submit
                <select
                  name="evidenceKind"
                  className={selectClass}
                  defaultValue="written"
                >
                  {writerVerificationEvidenceKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {writerVerificationEvidenceLabels[kind]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Time to respond
                <select name="hours" className={selectClass} defaultValue="24">
                  {writerVerificationHours.map((hours) => (
                    <option key={hours} value={hours}>
                      {hours} hours
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="grid gap-1.5 text-sm font-medium">
              Instructions for the writer
              <Textarea
                name="instructions"
                required
                minLength={5}
                maxLength={1500}
                rows={3}
                placeholder="Describe the specific document or response you need."
              />
            </label>
            {problem && (
              <p role="alert" className="text-sm text-destructive">
                {problem}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Sending…" : "Restrict and send request"}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            {review.error && (
              <p role="alert" className="text-sm text-destructive">
                Verification couldn’t load.{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={review.refresh}
                >
                  Try again
                </button>
              </p>
            )}
            {!request && !review.error && (
              <p role="status" className="text-sm text-muted-foreground">
                {review.data && !review.refreshing
                  ? "There is no verification request for this account."
                  : "Loading verification…"}
              </p>
            )}
            {request && (
              <div className="space-y-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>
                    {writerVerificationReasonLabels[request.reason]}
                  </strong>
                  <Badge
                    variant={
                      request.status === "expired" ||
                      request.status === "blocked"
                        ? "destructive"
                        : "secondary"
                    }
                  >
                    {request.status === "submitted"
                      ? "Response received"
                      : request.status === "requested"
                        ? "Awaiting response"
                        : request.status === "expired"
                          ? "Deadline missed"
                          : request.status === "cleared"
                            ? "Cleared"
                            : "Blocked"}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  Deadline{" "}
                  <LocalTime
                    at={request.deadline}
                    className="ml-1 font-medium text-foreground"
                  />
                </p>
                <div className="rounded-lg border p-3">
                  <p className="font-medium">
                    {writerVerificationEvidenceLabels[request.evidenceKind]}
                  </p>
                  <p className="mt-1 wrap-anywhere whitespace-pre-wrap text-muted-foreground">
                    {request.instructions}
                  </p>
                </div>
                {request.status === "expired" && (
                  <p>
                    The writer was blocked after the deadline passed without a
                    submission.
                  </p>
                )}
                {request.status === "submitted" && (
                  <section className="space-y-2 rounded-lg border bg-muted/40 p-3">
                    <h3 className="font-sans font-semibold">Writer response</h3>
                    {request.submitted && (
                      <LocalTime
                        at={request.submitted}
                        className="text-xs text-muted-foreground"
                      />
                    )}
                    {request.note && (
                      <p className="wrap-anywhere whitespace-pre-wrap">
                        {request.note}
                      </p>
                    )}
                    {request.documentName && (
                      <>
                        <Button asChild variant="outline" size="sm">
                          <a
                            href={"/api/writer-verifications/" + request.id}
                            aria-label={"Download " + request.documentName}
                          >
                            <Download aria-hidden="true" /> Download
                            verification document
                          </a>
                        </Button>
                        <p className="text-xs text-muted-foreground">
                          The document is removed when you complete the review.
                        </p>
                      </>
                    )}
                  </section>
                )}
              </div>
            )}
            {problem && (
              <p role="alert" className="text-sm text-destructive">
                {problem}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={busy}>
                Close
              </Button>
              {open && (
                <>
                  <Button
                    variant="destructive"
                    onClick={() => void decide("blocked")}
                    disabled={busy}
                  >
                    Block account
                  </Button>
                  <Button
                    onClick={() => void decide("cleared")}
                    disabled={busy}
                  >
                    {request.status === "submitted"
                      ? "Verify and restore access"
                      : "Cancel restriction"}
                  </Button>
                </>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
