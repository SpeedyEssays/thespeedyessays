import { useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { respondToWriterOffer } from "@/lib/writers.functions";
import {
  writerRejectionLabels,
  writerRejectionReasons,
  type WriterRejectionReason,
} from "@/lib/writers";

export function WriterOfferActions({
  assignmentId,
  onAnswered,
}: {
  assignmentId: string;
  onAnswered: (decision: "accepted" | "rejected") => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<WriterRejectionReason | "">("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function answer(decision: "accepted" | "rejected") {
    if (decision === "rejected" && !reason) return;
    setBusy(true);
    setProblem("");
    try {
      await respondToWriterOffer({
        data:
          decision === "rejected" && reason
            ? { assignmentId, decision, reason }
            : { assignmentId, decision: "accepted" },
      });
      toast.success(
        decision === "accepted"
          ? "Order confirmed and moved to In progress."
          : "Order declined. Support can offer it to another writer.",
      );
      onAnswered(decision);
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "Your response couldn’t be saved. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {rejecting ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void answer("rejected");
          }}
        >
          <label className="grid w-full gap-1 text-sm font-medium sm:w-auto">
            Reason for rejection
            <select
              className="h-9 rounded-md border bg-white px-2 text-sm font-normal"
              value={reason}
              onChange={(event) =>
                setReason(event.target.value as WriterRejectionReason | "")
              }
              required
              disabled={busy}
            >
              <option value="">Choose a reason</option>
              {writerRejectionReasons.map((value) => (
                <option key={value} value={value}>
                  {writerRejectionLabels[value]}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="submit"
            size="sm"
            variant="destructive"
            disabled={busy || !reason}
          >
            Reject order
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setRejecting(false);
              setReason("");
            }}
          >
            Go back
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            className="bg-emerald-700 text-white hover:bg-emerald-800"
            disabled={busy}
            onClick={() => void answer("accepted")}
          >
            <Check aria-hidden="true" /> Confirm order
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={() => setRejecting(true)}
          >
            <X aria-hidden="true" /> Reject
          </Button>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
    </div>
  );
}
