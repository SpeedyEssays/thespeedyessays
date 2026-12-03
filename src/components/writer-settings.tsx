import { type FormEvent, useId, useState } from "react";
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/min";
import { CircleCheck, Mail, Phone, Trash2, TriangleAlert } from "lucide-react";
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
import { auth } from "@/lib/supabase-account";
import { normalizeWriterPhone } from "@/lib/writer-phone";
import { useInboxData } from "@/lib/use-inbox-data";
import {
  deleteWriterPayout,
  getWriterPayout,
  saveWriterPhone,
  submitWriterPayout,
} from "@/lib/writer-services.functions";
import {
  writerDisplayId,
  writerPayoutLabels,
  writerPayoutMethods,
  type WriterPayoutMethod,
} from "@/lib/writers";

const loadPayout = async () => ({ account: await getWriterPayout() });
type PayoutDetails = { method: WriterPayoutMethod; email: string };
type PayoutConfirmation =
  | { action: "submit"; details: PayoutDetails }
  | {
      action: "delete";
      details: NonNullable<Awaited<ReturnType<typeof getWriterPayout>>>;
    };

export function WriterAccounts({
  onSupport,
  onChange,
}: {
  onSupport: () => void;
  onChange: () => void;
}) {
  const {
    data: result,
    error,
    refresh,
    refreshing,
  } = useInboxData(loadPayout, 15_000);
  const data = result?.account;
  const [confirmation, setConfirmation] = useState<PayoutConfirmation | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const deleting = confirmation?.action === "delete";

  function checkDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || refreshing || error) return;
    const form = new FormData(event.currentTarget);
    setProblem("");
    setConfirmation({
      action: "submit",
      details: {
        method: form.get("method") as WriterPayoutMethod,
        email: String(form.get("email") ?? "").trim(),
      },
    });
  }

  async function confirm() {
    if (!confirmation || busy) return;
    setBusy(true);
    setProblem("");
    try {
      if (confirmation.action === "delete") {
        const { revision, version } = confirmation.details;
        await deleteWriterPayout({ data: { revision, version } });
        toast.success("Payout method deleted.");
      } else {
        await submitWriterPayout({ data: confirmation.details });
        toast.success("Payout details sent to Support for confirmation.");
      }
      setConfirmation(null);
      refresh();
      onChange();
    } catch (failure) {
      setProblem(
        failure instanceof Error
          ? failure.message
          : "Couldn’t update your payout method.",
      );
      refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-sans text-2xl font-bold">Payout account</h1>
        {data && (
          <Badge
            className={
              data.confirmedAt
                ? "border-emerald-200 bg-emerald-100 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }
            variant="outline"
          >
            {data.confirmedAt ? "Confirmed" : "Pending confirmation"}
          </Badge>
        )}
      </div>
      {error && (
        <p className="text-sm text-red-700" role="status">
          Payout details couldn’t load. Retrying…
        </p>
      )}
      {!result ? (
        !error && (
          <p role="status" className="text-sm text-slate-600">
            Loading payout account…
          </p>
        )
      ) : data?.confirmedAt ? (
        <div className="space-y-4">
          <div className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <CircleCheck
              className="mt-0.5 size-5 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-semibold">{writerPayoutLabels[data.method]}</p>
              <p className="wrap-anywhere text-sm">{data.email}</p>
              <p className="mt-2 text-xs text-emerald-900">
                Confirmed <LocalTime at={data.confirmedAt} />
              </p>
            </div>
          </div>
          <p className="text-sm text-slate-700">
            To change your payout details, delete this method and submit a new
            one for Support to confirm.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
              disabled={busy || refreshing || error}
              onClick={() => {
                setProblem("");
                setConfirmation({ action: "delete", details: data });
              }}
            >
              <Trash2 aria-hidden="true" /> Delete payout method
            </Button>
            <Button type="button" variant="outline" onClick={onSupport}>
              Contact Support
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="max-w-lg space-y-4"
          key={data?.version ?? ""}
          onSubmit={checkDetails}
        >
          <p className="text-sm text-slate-600">
            Use the email registered to your Payoneer or PayPal account. Support
            will review your details.
          </p>
          <label className="grid gap-1.5 text-sm font-semibold">
            Payout method
            <select
              name="method"
              defaultValue={data?.method ?? ""}
              required
              className="h-10 rounded-md border bg-white px-3 font-normal"
            >
              <option value="" disabled>
                Select a method
              </option>
              {writerPayoutMethods.map((method) => (
                <option key={method} value={method}>
                  {writerPayoutLabels[method]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Payout email
            <Input
              name="email"
              type="email"
              defaultValue={data?.email}
              maxLength={320}
              required
            />
          </label>
          <Button
            type="submit"
            className="bg-indigo-700 text-white hover:bg-indigo-800"
            disabled={busy || refreshing || error}
          >
            Submit for confirmation
          </Button>
        </form>
      )}
      <Dialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmation(null);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>
              {deleting
                ? "Delete this payout method?"
                : "Check your payout details"}
            </DialogTitle>
            <DialogDescription>
              {deleting
                ? "You’ll need a newly confirmed method to request another payout. Any payment requests you’ve already submitted keep their original details."
                : "Double-check the method and email below. Use the email registered with your payout provider so Support can verify it."}
            </DialogDescription>
          </DialogHeader>
          {confirmation && (
            <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
              <TriangleAlert
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-semibold">
                  {writerPayoutLabels[confirmation.details.method]}
                </p>
                <p className="wrap-anywhere">{confirmation.details.email}</p>
              </div>
            </div>
          )}
          {problem && (
            <p role="alert" className="text-sm text-red-700">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmation(null)}
            >
              {deleting ? "Keep payout method" : "Go back"}
            </Button>
            <Button
              type="button"
              variant={deleting ? "destructive" : "default"}
              className={
                deleting
                  ? undefined
                  : "bg-indigo-700 text-white hover:bg-indigo-800"
              }
              disabled={busy}
              onClick={() => void confirm()}
            >
              {deleting
                ? busy
                  ? "Deleting…"
                  : "Delete payout method"
                : busy
                  ? "Submitting…"
                  : "Submit for review"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const writerCountries = getCountries()
  .map((country) => ({
    country,
    name: countryNames.of(country) ?? country,
    callingCode: getCountryCallingCode(country),
    flag: String.fromCodePoint(
      ...Array.from(country, (letter) => 127397 + letter.charCodeAt(0)),
    ),
  }))
  .sort((left, right) => left.name.localeCompare(right.name, "en"));

export function WriterProfile({
  account,
  onChange,
}: {
  account: {
    name: string;
    email?: string | null;
    phone: string;
    phoneCountry: string | null;
    writerNumber: number | null;
  };
  onChange: () => void;
}) {
  const phoneId = useId();
  const parsedPhone = parsePhoneNumberFromString(account.phone);
  const [country, setCountry] = useState(
    account.phoneCountry ?? parsedPhone?.country ?? "",
  );
  const [savingPhone, setSavingPhone] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [phoneProblem, setPhoneProblem] = useState("");
  const [passwordProblem, setPasswordProblem] = useState("");

  async function savePhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const phone = String(new FormData(event.currentTarget).get("phone") ?? "");
    if (!normalizeWriterPhone(phone, country || undefined)) {
      setPhoneProblem("Enter a valid number for the selected country.");
      return;
    }
    setPhoneProblem("");
    setSavingPhone(true);
    try {
      await saveWriterPhone({ data: { phone, country: country || undefined } });
      toast.success("Phone number saved.");
      onChange();
    } catch {
      setPhoneProblem("Couldn’t save your phone number. Try again.");
    } finally {
      setSavingPhone(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = String(fields.get("current") ?? "");
    const password = String(fields.get("password") ?? "");
    if (password !== fields.get("confirmation")) {
      setPasswordProblem("The new passwords don’t match.");
      return;
    }
    setPasswordProblem("");
    setSavingPassword(true);
    try {
      const { error } = await auth().updateUser({
        password,
        current_password: currentPassword,
      });
      if (error) {
        setPasswordProblem(error.message);
        return;
      }
      form.reset();
      toast.success("Your password was changed.");
    } catch {
      setPasswordProblem("Couldn’t change your password. Try again.");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <section className="space-y-4">
      <h1 className="font-sans text-2xl font-bold">Profile</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        <form
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          onSubmit={savePhone}
        >
          <h2 className="font-sans text-lg font-bold">Contact details</h2>
          <div className="space-y-1 rounded-xl bg-slate-50 p-3">
            <p className="font-semibold">{account.name}</p>
            {account.writerNumber !== null && (
              <p className="text-sm text-slate-700">
                Writer ID:{" "}
                <strong>{writerDisplayId(account.writerNumber)}</strong>
              </p>
            )}
            {account.email && (
              <p className="flex items-center gap-2 text-sm text-slate-700">
                <Mail className="size-4 shrink-0" aria-hidden="true" />
                <span className="wrap-anywhere">{account.email}</span>
              </p>
            )}
          </div>
          <label className="grid gap-1.5 text-sm font-semibold">
            Country or region
            <select
              value={country}
              autoComplete="country"
              className="ww-country-select h-9 max-w-full min-w-0 truncate rounded-md border bg-white px-2 font-normal"
              onChange={(event) =>
                setCountry(event.target.value as CountryCode)
              }
            >
              <option value="">Choose a country or region</option>
              {writerCountries.map((option) => (
                <option key={option.country} value={option.country}>
                  {option.flag} {option.name} (+{option.callingCode})
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-1.5 text-sm font-semibold">
            <label htmlFor={phoneId} className="flex items-center gap-2">
              <Phone className="size-4" aria-hidden="true" /> Phone number
            </label>
            <Input
              id={phoneId}
              aria-describedby={phoneId + "-hint"}
              name="phone"
              type="tel"
              defaultValue={parsedPhone?.nationalNumber ?? account.phone}
              placeholder={
                country ? "Enter your local number" : "+1 (202) 555-0147"
              }
              autoComplete="tel"
              maxLength={40}
            />
            <span
              id={phoneId + "-hint"}
              className="text-xs font-normal text-slate-600"
            >
              {country
                ? "Enter your local number or the full international number."
                : "Choose your country or enter the full number with +."}
            </span>
          </div>
          {phoneProblem && (
            <p role="alert" className="text-sm text-red-700">
              {phoneProblem}
            </p>
          )}
          <Button
            type="submit"
            className="bg-indigo-700 text-white hover:bg-indigo-800"
            disabled={savingPhone}
          >
            {savingPhone ? "Saving…" : "Save phone number"}
          </Button>
        </form>
        <form
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          onSubmit={savePassword}
        >
          <h2 className="font-sans text-lg font-bold">Change password</h2>
          <label className="grid gap-1.5 text-sm font-semibold">
            Current password
            <Input
              type="password"
              name="current"
              autoComplete="current-password"
              required
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            New password
            <Input
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Confirm new password
            <Input
              type="password"
              name="confirmation"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          {passwordProblem && (
            <p role="alert" className="text-sm text-red-700">
              {passwordProblem}
            </p>
          )}
          <Button
            type="submit"
            className="bg-indigo-700 text-white hover:bg-indigo-800"
            disabled={savingPassword}
          >
            {savingPassword ? "Updating…" : "Change password"}
          </Button>
        </form>
      </div>
    </section>
  );
}
