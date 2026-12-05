import { useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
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
  checkWriterDecisionGmail,
  connectWriterDecisionGmail,
  testWriterGmailDelivery,
} from "@/lib/staff-writer-accounts.functions";
import {
  writerDecisionEmailIssue,
  writerGmailAddress,
} from "@/lib/writer-decision-email";

export function StaffWriterGmail({
  canManageStaff,
  onConnect,
}: {
  canManageStaff: boolean;
  onConnect: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<
    "checking" | "saving" | "testing" | null
  >(null);
  const [issue, setIssue] = useState("");

  async function check() {
    setStatus("checking");
    try {
      const result = await checkWriterDecisionGmail();
      if (result === "ready") toast.success("WritersWave Gmail is connected.");
      else toast.warning(writerDecisionEmailIssue(result));
    } catch {
      toast.error("Couldn’t check the WritersWave Gmail connection.");
    } finally {
      setStatus(null);
    }
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status) return;
    const form = new FormData(event.currentTarget);
    setIssue("");
    setStatus("saving");
    try {
      const result = await connectWriterDecisionGmail({
        data: {
          url: String(form.get("url") ?? ""),
          secret: String(form.get("secret") ?? ""),
        },
      });
      if (result === "ready" || result === "saved-quota") {
        setOpen(false);
        if (result === "saved-quota")
          toast.warning(writerDecisionEmailIssue("quota"));
        else toast.success("WritersWave Gmail is connected.");
        onConnect();
      } else {
        setIssue(writerDecisionEmailIssue(result));
      }
    } catch {
      setIssue("Couldn’t save the WritersWave Gmail connection.");
    } finally {
      setStatus(null);
    }
  }

  async function testDelivery() {
    setStatus("testing");
    setIssue("");
    try {
      const result = await testWriterGmailDelivery();
      if (result === "queued")
        toast.success(
          "Gmail accepted the test email. Check " + writerGmailAddress + ".",
        );
      else setIssue(writerDecisionEmailIssue(result));
    } catch {
      setIssue("Couldn’t send the test email.");
    } finally {
      setStatus(null);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={status !== null}
        onClick={() => void check()}
      >
        <Mail />{" "}
        {status === "checking" ? "Checking Gmail…" : "Check Gmail connection"}
      </Button>
      {canManageStaff && (
        <>
          <Button type="button" variant="outline" onClick={() => setOpen(true)}>
            Connect Gmail
          </Button>
          <Dialog
            open={open}
            onOpenChange={(next) => {
              if (status) return;
              setIssue("");
              setOpen(next);
            }}
          >
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>WritersWave Gmail</DialogTitle>
                <DialogDescription>
                  Use the Apps Script deployment for {writerGmailAddress}. The
                  portal verifies the connection with Google before saving it.
                </DialogDescription>
              </DialogHeader>
              <form
                className="grid gap-4"
                onSubmit={(event) => void connect(event)}
              >
                <label className="grid gap-1.5 text-sm font-medium">
                  Apps Script deployment URL
                  <Input
                    type="url"
                    name="url"
                    placeholder="https://script.google.com/macros/s/…/exec"
                    required
                    maxLength={512}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  WritersWave signing secret
                  <Input
                    type="password"
                    name="secret"
                    autoComplete="off"
                    required
                    maxLength={128}
                    aria-describedby="writer-gmail-secret-help"
                  />
                  <span
                    id="writer-gmail-secret-help"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    WRITERSWAVE_EMAIL_SECRET in Project Settings → Script
                    properties
                  </span>
                </label>
                {issue && (
                  <p role="alert" className="text-sm text-destructive">
                    {issue}
                  </p>
                )}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={status !== null}
                    onClick={() => void testDelivery()}
                  >
                    {status === "testing" ? "Sending…" : "Send test email"}
                  </Button>
                  <Button type="submit" disabled={status !== null}>
                    {status === "saving"
                      ? "Checking Gmail…"
                      : "Verify and save"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
