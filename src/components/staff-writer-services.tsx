import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { LocalTime } from "@/components/local-time";
import { RemoveFromPortal } from "@/components/remove-from-portal";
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
import { useInboxData } from "@/lib/use-inbox-data";
import {
  listWriterPayoutsForStaff,
  reviewWriterPayout,
  sendWriterAnnouncement,
  deleteWriterAnnouncement,
  listWriterAnnouncementsForStaff,
} from "@/lib/writer-services.functions";
import { writerPayoutLabels } from "@/lib/writers";

type Payout = Awaited<ReturnType<typeof listWriterPayoutsForStaff>>[number];

export function StaffWriterPayouts() {
  const { data, error, refresh } = useInboxData(
    listWriterPayoutsForStaff,
    15_000,
  );
  const [selected, setSelected] = useState<Payout | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function review() {
    if (!selected) return;
    setBusy(true);
    setProblem("");
    try {
      await reviewWriterPayout({
        data: {
          writerId: selected.writerId,
          revision: selected.revision,
          version: selected.version,
          confirm: !selected.confirmedAt,
        },
      });
      toast.success(
        selected.confirmedAt
          ? "Payout details unlocked for the writer."
          : "Payout details confirmed and locked.",
      );
      setSelected(null);
      refresh();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t update the payout account.",
      );
      refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h3 className="font-sans text-lg font-semibold">
        Writer payout accounts
      </h3>
      {error && (
        <p role="status" className="text-sm text-destructive">
          Couldn’t load payout accounts. Retrying…
        </p>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading payout accounts…
        </p>
      )}
      {data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No writers have submitted payout details yet.
        </p>
      )}
      {!!data?.length && (
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Writer</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Payout email</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((account) => (
                <TableRow key={account.writerId}>
                  <TableCell className="font-medium">
                    {account.writer}
                  </TableCell>
                  <TableCell>{writerPayoutLabels[account.method]}</TableCell>
                  <TableCell className="max-w-60 wrap-anywhere whitespace-normal">
                    {account.email}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={account.confirmedAt ? "default" : "secondary"}
                    >
                      {account.confirmedAt
                        ? "Confirmed"
                        : "Pending confirmation"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <LocalTime at={account.updatedAt} />
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setProblem("");
                        setSelected(account);
                      }}
                    >
                      {account.confirmedAt
                        ? "Unlock for edits"
                        : "Confirm details"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open && !busy) setSelected(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {selected?.confirmedAt
                ? "Unlock confirmed payout details?"
                : "Confirm these payout details?"}
            </DialogTitle>
            <DialogDescription>
              {selected?.confirmedAt
                ? "Unlock after you’ve verified the writer’s identity. Their updated details will need confirmation again."
                : "Confirm the method and email with the writer. Confirmed payout details are locked for the writer."}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <p className="wrap-anywhere text-sm font-medium">
              {selected.writer} · {writerPayoutLabels[selected.method]} ·{" "}
              {selected.email}
            </p>
          )}
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setSelected(null)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={busy} onClick={() => void review()}>
              {selected?.confirmedAt
                ? "Verified, unlock account"
                : "Confirm account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function StaffWriterAnnouncements() {
  const { data, error, refresh } = useInboxData(
    listWriterAnnouncementsForStaff,
    15_000,
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setProblem("");
    try {
      await sendWriterAnnouncement({
        data: {
          title: String(fields.get("title") ?? ""),
          body: String(fields.get("body") ?? ""),
        },
      });
      form.reset();
      refresh();
      toast.success("Announcement sent to the WritersWave dashboard.");
    } catch {
      setProblem("Couldn’t publish the announcement. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={send}
        className="max-w-2xl space-y-4 rounded-xl border bg-card p-5"
      >
        <h3 className="font-sans text-lg font-semibold">
          Send a writer announcement
        </h3>
        <p className="text-sm text-muted-foreground">
          Publish an update to all approved writers in WritersWave.
        </p>
        <label className="grid gap-1.5 text-sm font-medium">
          Title
          <Input name="title" maxLength={120} required />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Message
          <Textarea name="body" maxLength={10000} required rows={5} />
        </label>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Publishing…" : "Publish announcement"}
        </Button>
      </form>
      <section
        className="max-w-2xl space-y-3 rounded-xl border bg-card p-5"
        aria-labelledby="published-writer-announcements"
      >
        <h3
          id="published-writer-announcements"
          className="font-sans text-lg font-semibold"
        >
          Published announcements
        </h3>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            Announcements couldn’t load. Retrying…
          </p>
        )}
        {!data && !error && (
          <p role="status" className="text-sm text-muted-foreground">
            Loading announcements…
          </p>
        )}
        {data?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No published announcements.
          </p>
        )}
        {data?.map((item) => (
          <article key={item.id} className="space-y-2 rounded-lg border p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="wrap-anywhere text-sm font-semibold">
                  {item.title}
                </h4>
                <LocalTime
                  at={item.at}
                  className="text-xs text-muted-foreground"
                />
              </div>
              <RemoveFromPortal
                item="announcement"
                name={item.title}
                onRemove={async () => {
                  await deleteWriterAnnouncement({ data: { id: item.id } });
                  toast.success("Announcement deleted.");
                  refresh();
                }}
              />
            </div>
            <p className="wrap-anywhere whitespace-pre-wrap text-sm text-muted-foreground">
              {item.body}
            </p>
          </article>
        ))}
      </section>
    </div>
  );
}
