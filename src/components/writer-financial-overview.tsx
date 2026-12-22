import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { CircleDollarSign, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { LocalTime } from "@/components/local-time";
import { WriterAccounts } from "@/components/writer-settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatUSD } from "@/lib/pricing";
import { useInboxData } from "@/lib/use-inbox-data";
import { parseUSDCents } from "@/lib/wallet";
import {
  formatWriterPaymentDate,
  minimumWriterPayout,
  payoutProcessingDays,
  writerFinanceLabels,
  writerPayoutStatusLabels,
} from "@/lib/writer-finance";
import {
  getWriterFinancialOverview,
  getWriterPayoutStatement,
  requestWriterPayment,
} from "@/lib/writer-finance.functions";
import { writerPayoutLabels } from "@/lib/writers";

type Overview = Awaited<ReturnType<typeof getWriterFinancialOverview>>;
type Entry = Overview["current"][number];
type Payment = Overview["history"][number];

function money(cents: number) {
  return formatUSD(cents / 100);
}

export function WriterFinancialOverview({
  initialTab = "current",
  pendingCents,
  financeRevision,
  onChange,
  onSupport,
}: {
  initialTab?: "current" | "accounts";
  pendingCents: number;
  financeRevision: number;
  onChange: () => void;
  onSupport: () => void;
}) {
  const { data, error, refresh } = useInboxData(
    getWriterFinancialOverview,
    15_000,
  );
  const [tab, setTab] = useState<string>(initialTab);
  const lastFinanceRevision = useRef(financeRevision);
  useEffect(() => {
    if (lastFinanceRevision.current === financeRevision) return;
    lastFinanceRevision.current = financeRevision;
    refresh();
  }, [financeRevision, refresh]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-sans text-2xl font-bold">Financial overview</h1>
        {data && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-emerald-950">
            <CircleDollarSign
              className="size-5 text-emerald-700"
              aria-hidden="true"
            />
            <div>
              <p className="text-xs font-semibold">Available balance</p>
              <p className="text-xl font-bold tabular-nums">
                {money(data.balance)}
              </p>
            </div>
          </div>
        )}
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList
          aria-label="Writer finances"
          className="h-auto max-w-full flex-wrap justify-start"
        >
          <TabsTrigger value="current">Current</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="accounts">Accounts</TabsTrigger>
          <TabsTrigger value="faq">Payment FAQ</TabsTrigger>
        </TabsList>
        {error && (
          <p role="status" className="mt-2 text-sm text-amber-900">
            We couldn’t refresh your finances. Please try again shortly.
          </p>
        )}
        <TabsContent value="current" className="mt-3">
          {data ? (
            <WriterCurrent
              overview={data}
              pendingCents={pendingCents}
              onAccounts={() => setTab("accounts")}
              onRequested={() => {
                refresh();
                onChange();
              }}
            />
          ) : (
            !error && (
              <p role="status" className="text-sm text-slate-600">
                Loading your balance…
              </p>
            )
          )}
        </TabsContent>
        <TabsContent value="history" className="mt-3">
          {data ? (
            <WriterPaymentHistory
              payments={data.history}
              onSupport={onSupport}
            />
          ) : (
            !error && (
              <p role="status" className="text-sm text-slate-600">
                Loading payment history…
              </p>
            )
          )}
        </TabsContent>
        <TabsContent value="accounts" className="mt-3">
          <WriterAccounts onSupport={onSupport} onChange={refresh} />
        </TabsContent>
        <TabsContent value="faq" className="mt-3">
          <WriterPaymentFaq onSupport={onSupport} />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function WriterCurrent({
  overview,
  pendingCents,
  onAccounts,
  onRequested,
}: {
  overview: Overview;
  pendingCents: number;
  onAccounts: () => void;
  onRequested: () => void;
}) {
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");
  const requestId = useRef<string | null>(null);
  const amountCents = parseUSDCents(amount);
  const { balance, confirmedMethod, current, openingCents, schedule } =
    overview;
  const eligible = balance >= minimumWriterPayout && confirmedMethod !== null;
  const earnings = current.reduce(
    (total, row) =>
      row.kind === "earning" ||
      row.kind === "price-increase" ||
      row.kind === "price-correction"
        ? total + row.cents
        : total,
    0,
  );
  const tips = current.reduce(
    (total, row) => (row.kind === "tip" ? total + row.cents : total),
    0,
  );
  const bonuses = current.reduce(
    (total, row) => (row.kind === "bonus" ? total + row.cents : total),
    0,
  );
  const fines = current.reduce(
    (total, row) =>
      row.kind === "fine" || row.kind === "fine-reversal"
        ? total + row.cents
        : total,
    0,
  );

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      amountCents === null ||
      amountCents < minimumWriterPayout ||
      amountCents > balance ||
      pending
    )
      return;
    setPending(true);
    setProblem("");
    requestId.current ??= crypto.randomUUID();
    try {
      const result = await requestWriterPayment({
        data: { id: requestId.current, amountCents },
      });
      toast.success("Your payment request was received.", {
        description:
          "Our estimated arrival is " +
          formatWriterPaymentDate(result.expectedOn) +
          ".",
      });
      requestId.current = null;
      setShowPaymentForm(false);
      setAmount("");
      onRequested();
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "Couldn’t request payment. Try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-sans text-lg font-bold text-emerald-950">
              {schedule.open
                ? "Payment requests are open today"
                : "Next payment request date"}
            </h2>
            <p className="mt-1 text-sm text-emerald-950">
              {schedule.open
                ? "Today’s requests have an estimated arrival date of " +
                  formatWriterPaymentDate(schedule.expectedOn) +
                  "."
                : formatWriterPaymentDate(schedule.nextOn)}
            </p>
          </div>
          {schedule.open && (
            <Button
              type="button"
              disabled={!eligible || pending}
              className="bg-emerald-700 text-white hover:bg-emerald-800"
              onClick={() => {
                setAmount((balance / 100).toFixed(2));
                setProblem("");
                setShowPaymentForm(true);
              }}
            >
              Request payment
            </Button>
          )}
        </div>
        <p className="text-sm text-slate-700">
          Minimum request {money(minimumWriterPayout)} USD.{" "}
          {confirmedMethod
            ? "Your confirmed method is " +
              writerPayoutLabels[confirmedMethod] +
              "."
            : "A confirmed payout account is required."}
          {!confirmedMethod && (
            <button
              type="button"
              className="ml-1 font-semibold text-indigo-800 underline underline-offset-2"
              onClick={onAccounts}
            >
              View Accounts
            </button>
          )}
        </p>
        {schedule.open && eligible && showPaymentForm && (
          <form
            className="space-y-3 rounded-xl border border-emerald-200 bg-white p-4"
            onSubmit={request}
          >
            <label className="grid max-w-xs gap-1 text-sm font-semibold">
              Amount in USD
              <Input
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                inputMode="decimal"
                autoComplete="off"
                required
              />
            </label>
            {amountCents !== null &&
              amountCents >= minimumWriterPayout &&
              amountCents <= balance && (
                <p className="text-sm text-slate-700">
                  Balance after request {money(balance - amountCents)}.
                </p>
              )}
            {problem && (
              <p role="alert" className="text-sm text-red-700">
                {problem}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                disabled={
                  pending ||
                  amountCents === null ||
                  amountCents < minimumWriterPayout ||
                  amountCents > balance
                }
                className="bg-emerald-700 text-white hover:bg-emerald-800"
              >
                {pending ? "Submitting…" : "Submit request"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setShowPaymentForm(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      </section>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-sans text-lg font-bold">Current statement</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {[
            ["Carried forward", openingCents],
            ["Order earnings", earnings],
            ["Customer tips", tips],
            ["Bonuses", bonuses],
            ["Net fines", fines],
          ].map(([label, cents]) => (
            <div key={label} className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-xs font-semibold text-slate-600">{label}</dt>
              <dd className="font-bold tabular-nums">{money(Number(cents))}</dd>
            </div>
          ))}
        </dl>
        {pendingCents > 0 && (
          <p className="text-sm text-slate-700">
            {money(pendingCents)} awaits order approval.
          </p>
        )}
        <WriterTransactionTable
          entries={current}
          empty="No new transactions in this period."
        />
      </section>
    </div>
  );
}

function WriterTransactionTable({
  entries,
  empty,
}: {
  entries: Entry[];
  empty: string;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <Table>
        <TableHeader className="bg-slate-50">
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Order</TableHead>
            <TableHead>Transaction</TableHead>
            <TableHead>Details</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {!entries.length && (
            <TableRow>
              <TableCell
                colSpan={5}
                className="py-6 text-center text-slate-600"
              >
                {empty}
              </TableCell>
            </TableRow>
          )}
          {entries.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell>
                <LocalTime at={entry.createdAt} />
              </TableCell>
              <TableCell>{entry.code}</TableCell>
              <TableCell className="font-medium">
                {writerFinanceLabels[entry.kind]}
              </TableCell>
              <TableCell className="min-w-32 max-w-80 wrap-anywhere whitespace-normal">
                {entry.reason}
              </TableCell>
              <TableCell
                className={
                  "text-right font-semibold tabular-nums " +
                  (entry.cents < 0 ? "text-red-800" : "text-emerald-800")
                }
              >
                {money(entry.cents)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function WriterPaymentHistory({
  payments,
  onSupport,
}: {
  payments: Payment[];
  onSupport: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-sans text-lg font-bold">Payment history</h2>
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <Table>
          <TableHeader className="bg-slate-50">
            <TableRow>
              <TableHead>Requested</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Estimated arrival</TableHead>
              <TableHead className="text-right">Requested amount</TableHead>
              <TableHead>Statement</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-7 text-center text-slate-600"
                >
                  Your payment requests will appear here.
                </TableCell>
              </TableRow>
            )}
            {payments.map((payment) => (
              <TableRow key={payment.id}>
                <TableCell>
                  <LocalTime at={payment.requestedAt} />
                </TableCell>
                <TableCell>{writerPayoutLabels[payment.method]}</TableCell>
                <TableCell>
                  <Badge
                    variant={
                      payment.status === "declined" ? "outline" : "secondary"
                    }
                  >
                    {writerPayoutStatusLabels[payment.status]}
                  </Badge>
                </TableCell>
                <TableCell>
                  {payment.status === "declined"
                    ? "—"
                    : formatWriterPaymentDate(payment.expectedOn)}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {money(payment.amountCents)}
                </TableCell>
                <TableCell>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-expanded={selected === payment.id}
                    onClick={() =>
                      setSelected(selected === payment.id ? null : payment.id)
                    }
                  >
                    {selected === payment.id ? "Close" : "View"}
                    <ChevronDown aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {payments
        .filter((item) => item.id === selected)
        .map((item) => (
          <WriterStatement key={item.id} item={item} onSupport={onSupport} />
        ))}
    </section>
  );
}

function WriterStatement({
  item,
  onSupport,
}: {
  item: Payment;
  onSupport: () => void;
}) {
  const load = useCallback(
    () => getWriterPayoutStatement({ data: { id: item.id } }),
    [item.id],
  );
  const { data, error } = useInboxData(load, 30_000);
  return (
    <section className="space-y-3 rounded-xl border bg-slate-50 p-4">
      <h3 className="font-sans font-semibold">
        Statement for request on <LocalTime at={item.requestedAt} />
      </h3>
      <p className="text-sm">
        Opening balance {money(item.openingCents)} · Requested{" "}
        {money(item.amountCents)} · Carried forward {money(item.remainingCents)}
      </p>
      {item.reviewedAt && (
        <p className="wrap-anywhere text-sm">
          {item.status === "sent"
            ? "Sent · Reference " + item.resolution
            : "Declined and returned to balance · " + item.resolution}{" "}
          · <LocalTime at={item.reviewedAt} />
        </p>
      )}
      {error && (
        <p role="status" className="text-sm text-red-700">
          Couldn’t load statement transactions.
        </p>
      )}
      {data ? (
        <WriterTransactionTable
          entries={data}
          empty="This request used funds carried forward."
        />
      ) : (
        !error && (
          <p role="status" className="text-sm">
            Loading statement transactions…
          </p>
        )
      )}
      {item.status !== "declined" && (
        <Button type="button" size="sm" variant="outline" onClick={onSupport}>
          Get help with this payment
        </Button>
      )}
    </section>
  );
}

function WriterPaymentFaq({ onSupport }: { onSupport: () => void }) {
  const questions = [
    [
      "When can I request payment?",
      "Requests open on the 4th and 18th of every month. Go to Current and select Request payment when the window opens.",
    ],
    [
      "What is the minimum payment?",
      "Each request must be at least $100 USD. You can request part of your balance and carry the rest into the next statement.",
    ],
    [
      "When will my payment arrive?",
      `WritersWave estimates arrival in ${payoutProcessingDays} weekdays from your request. Check the estimated date in History. Banking holidays and provider processing can affect delivery.`,
    ],
    [
      "Which payment accounts can I use?",
      "Choose Payoneer, PayPal or Skrill under Accounts. Support must confirm your method before you can request a payout. To change a confirmed method, open a payout ticket and ask Support to unlock it.",
    ],
    [
      "What happens after I submit a request?",
      "The requested amount is reserved right away and the current transactions move to History. Any remaining funds carry forward. A declined request returns its amount to your available balance.",
    ],
    [
      "What if the estimated date has passed?",
      "Open a payout ticket and include the request date and amount. If your statement shows a payment reference, include that reference too.",
    ],
  ];
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-3 font-sans text-lg font-bold">Payment FAQ</h2>
      {questions.map(([question, answer]) => (
        <details
          key={question}
          className="rounded-lg border border-slate-200 px-3.5 py-3"
        >
          <summary className="cursor-pointer text-sm font-semibold">
            {question}
          </summary>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">
            {answer}
          </p>
        </details>
      ))}
      <div className="flex flex-wrap items-center gap-3 pt-2 text-sm">
        <Button type="button" variant="outline" size="sm" onClick={onSupport}>
          Open a payout ticket
        </Button>
        <a
          className="text-indigo-800 underline underline-offset-2"
          href="https://developer.paypal.com/payouts/payment-processing/"
          target="_blank"
          rel="noreferrer"
        >
          PayPal processing
        </a>
        <a
          className="text-indigo-800 underline underline-offset-2"
          href="https://www.payoneer.com/mass-payouts/"
          target="_blank"
          rel="noreferrer"
        >
          Payoneer processing
        </a>
      </div>
    </section>
  );
}
