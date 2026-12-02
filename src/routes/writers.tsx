import { type ReactNode, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  Inbox,
  Search,
  Wallet,
  Waves,
} from "lucide-react";
import { z } from "zod";
import { LocalTime } from "@/components/local-time";
import { SignOut } from "@/components/sign-out";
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
import { WriterOrder } from "@/components/writer-order";
import { getPortalSession } from "@/lib/identity.functions";
import { formatDeadlineDistance } from "@/lib/order-deadline";
import {
  assignmentTypeLabel,
  formatOrderLength,
  formatUSD,
} from "@/lib/pricing";
import { useInboxData } from "@/lib/use-inbox-data";
import { useOrderClock } from "@/lib/use-portal-clock";
import { cn } from "@/lib/utils";
import { getWriterWorkspace } from "@/lib/writers.functions";
import { writerOrderTabLabels, type WriterOrderTab } from "@/lib/writers";

const views = ["available", "assignments", "earnings"] as const;
const stages = Object.keys(writerOrderTabLabels) as WriterOrderTab[];
const searchSchema = z.object({
  view: z.enum(views).optional().catch(undefined),
  stage: z.enum(stages).optional().catch(undefined),
  order: z.string().max(20).optional().catch(undefined),
});

export const Route = createFileRoute("/writers")({
  validateSearch: (search) => searchSchema.parse(search),
  beforeLoad: async () => ({ session: await getPortalSession() }),
  loader: async ({ context }) =>
    context.session.user?.isWriter ? getWriterWorkspace() : null,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [
      { title: "WritersWave | Writer workspace" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WritersPage,
});

type Workspace = Awaited<ReturnType<typeof getWriterWorkspace>>;
type Order = NonNullable<Workspace["work"]>["market"][number];

const navigation = [
  { view: "available", label: "Available work", Icon: BriefcaseBusiness },
  { view: "assignments", label: "My orders", Icon: Inbox },
  { view: "earnings", label: "Earnings", Icon: Wallet },
] as const;

function WritersPage() {
  const initial = Route.useLoaderData();
  const { session } = Route.useRouteContext();
  const { view = "available", stage = "active", order } = Route.useSearch();
  const { data, error, refresh } = useInboxData(
    getWriterWorkspace,
    15_000,
    Boolean(initial),
  );
  const workspace = data ?? initial;

  if (!workspace)
    return (
      <WriterShell signedIn={Boolean(session.user)}>
        <section className="mx-auto mt-6 grid max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm md:mt-14 md:grid-cols-2">
          <div className="bg-[#151e3b] p-8 text-white sm:p-11">
            <Waves
              className="mb-8 size-12 rounded-2xl bg-indigo-500/25 p-2.5 text-indigo-200"
              aria-hidden="true"
            />
            <h1 className="font-sans text-4xl font-bold tracking-tight">
              WritersWave
            </h1>
            <p className="mt-4 max-w-sm text-base leading-relaxed text-slate-200">
              Find SpeedyEssays assignments, submit work for staff review, and
              track your writer fees in one workspace.
            </p>
          </div>
          <div className="flex flex-col justify-center p-8 sm:p-11">
            <h2 className="font-sans text-2xl font-bold tracking-tight">
              Writer access
            </h2>
            {session.problem === "blocked" && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                Your account is blocked. Contact your team.
              </p>
            )}
            {session.user ? (
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Sign out of this account to use your WritersWave login.
              </p>
            ) : (
              <>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  New writers confirm their email and wait for staff approval
                  before opening order briefs.
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <Button
                    asChild
                    className="bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    <Link to="/account" search={{ next: "/writers" }}>
                      Writer sign in <ArrowUpRight />
                    </Link>
                  </Button>
                  <Button variant="outline" asChild>
                    <Link
                      to="/account"
                      search={{ next: "/writers", signup: true }}
                    >
                      Create an account
                    </Link>
                  </Button>
                </div>
              </>
            )}
          </div>
        </section>
      </WriterShell>
    );

  if (!workspace.work)
    return (
      <WriterShell signedIn name={workspace.account.name}>
        <section
          className="mx-auto mt-8 max-w-lg space-y-3 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
          aria-labelledby="writer-access-state"
        >
          <Badge
            variant={
              workspace.account.status === "blocked"
                ? "destructive"
                : "secondary"
            }
          >
            {workspace.account.status === "blocked"
              ? "Blocked"
              : "Pending review"}
          </Badge>
          <h1 id="writer-access-state" className="font-sans text-2xl font-bold">
            {workspace.account.status === "blocked"
              ? "Your WritersWave account is blocked"
              : "Your account is awaiting staff approval"}
          </h1>
          <p className="text-sm text-slate-600">
            {workspace.account.status === "blocked"
              ? "Contact the SpeedyEssays team about restoring access."
              : "You can browse orders and apply after the team activates your writer account."}
          </p>
        </section>
      </WriterShell>
    );

  const work = workspace.work;
  const appliedCodes = new Set(work.applied.map((item) => item.code));
  const openAssignments = work.assigned.filter(
    (item) =>
      item.stage === "active" ||
      item.stage === "review" ||
      item.stage === "revision",
  ).length;
  const stageRows =
    stage === "applied"
      ? work.applied
      : work.assigned.filter((item) => item.stage === stage);

  return (
    <WriterShell signedIn name={workspace.account.name}>
      <nav
        className="mb-6 flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"
        aria-label="Writer workspace"
      >
        {navigation.map(({ view: destination, label, Icon }) => (
          <Link
            to="/writers"
            search={{ view: destination }}
            key={destination}
            aria-current={view === destination ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600 sm:px-4",
              view === destination
                ? "bg-indigo-100 text-indigo-950"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-950",
            )}
          >
            <Icon className="size-4" aria-hidden="true" /> {label}
          </Link>
        ))}
      </nav>
      {error && (
        <p role="status" className="mb-3 text-sm text-slate-600">
          Live order updates are temporarily unavailable.
        </p>
      )}
      {order ? (
        <>
          <Link
            to="/writers"
            search={{ view, stage }}
            className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-indigo-800 hover:underline"
          >
            <ArrowLeft className="size-4" /> Back to{" "}
            {view === "available"
              ? "available work"
              : view === "earnings"
                ? "earnings"
                : "my orders"}
          </Link>
          <WriterOrder key={order} code={order} onChange={refresh} />
        </>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric label="Available orders" value={work.market.length} />
            <Metric label="Active assignments" value={openAssignments} />
            <Metric label="Unread messages" value={work.unread} />
            <Metric
              label="Approved earnings"
              value={formatUSD(work.approvedCents / 100)}
            />
          </div>
          {view === "available" && (
            <OrderList
              title="Available orders"
              rows={work.market}
              appliedCodes={appliedCodes}
              view={view}
            />
          )}
          {view === "assignments" && (
            <section className="space-y-4">
              <nav className="flex flex-wrap gap-2" aria-label="Order status">
                {stages.map((key) => {
                  const count =
                    key === "applied"
                      ? work.applied.length
                      : work.assigned.filter((item) => item.stage === key)
                          .length;
                  return (
                    <Button
                      asChild
                      size="sm"
                      variant={key === stage ? "default" : "outline"}
                      key={key}
                      className={
                        key === stage
                          ? "bg-indigo-600 text-white hover:bg-indigo-700"
                          : "bg-white"
                      }
                    >
                      <Link
                        to="/writers"
                        search={{ view: "assignments", stage: key }}
                        aria-current={key === stage ? "page" : undefined}
                      >
                        {writerOrderTabLabels[key]}{" "}
                        <span className="tabular-nums opacity-75">{count}</span>
                      </Link>
                    </Button>
                  );
                })}
              </nav>
              <OrderList
                key={stage}
                title={writerOrderTabLabels[stage]}
                rows={stageRows}
                appliedCodes={appliedCodes}
                view={view}
                stage={stage}
              />
            </section>
          )}
          {view === "earnings" && (
            <section className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Metric
                  label="Approved fees"
                  value={formatUSD(work.approvedCents / 100)}
                />
                <Metric
                  label="Awaiting customer approval"
                  value={formatUSD(work.deliveredCents / 100)}
                />
              </div>
              <OrderList
                title="Earnings by order"
                rows={work.assigned.filter(
                  (item) =>
                    item.stage === "approved" ||
                    item.stage === "delivered" ||
                    item.stage === "review",
                )}
                appliedCodes={appliedCodes}
                view={view}
              />
              <details className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
                <summary className="cursor-pointer font-semibold text-slate-950">
                  Fees and deadlines
                </summary>
                <ul className="mt-3 space-y-2 leading-relaxed text-slate-700">
                  <li>
                    Your fee is 20% of the order total when Support assigns it.
                    It appears as approved after the customer approves the
                    delivery.
                  </li>
                  <li>
                    Your initial deadline uses 20% of the time remaining when
                    you receive the assignment. Upload a draft before asking
                    Support for more time.
                  </li>
                  <li>
                    For a question about an order or its fee, open the order and
                    message Support.
                  </li>
                </ul>
              </details>
            </section>
          )}
        </>
      )}
    </WriterShell>
  );
}

function WriterShell({
  children,
  name,
  signedIn,
}: {
  children: ReactNode;
  name?: string;
  signedIn?: boolean;
}) {
  return (
    <div className="min-h-screen bg-[#f1f3fa] text-slate-950">
      <header className="border-b border-slate-800 bg-[#141b32] text-white">
        <div className="mx-auto flex min-h-18 max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-7">
          <Link
            to="/writers"
            search={{}}
            className="flex items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-indigo-300"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-indigo-500 text-white">
              <Waves className="size-5" aria-hidden="true" />
            </span>
            WritersWave
          </Link>
          <div className="flex items-center gap-3 text-sm">
            {name && (
              <span className="hidden max-w-48 truncate font-medium text-slate-200 sm:inline">
                {name}
              </span>
            )}
            {signedIn ? (
              <SignOut />
            ) : (
              <Link
                to="/"
                className="rounded-md px-2 py-1 font-medium text-slate-200 hover:underline"
              >
                SpeedyEssays <ArrowUpRight className="ml-0.5 inline size-3.5" />
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-7 sm:py-8">
        {children}
      </main>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
        {value}
      </p>
    </div>
  );
}

function OrderList({
  title,
  rows,
  appliedCodes,
  view,
  stage,
}: {
  title: string;
  rows: Order[];
  appliedCodes: ReadonlySet<string>;
  view: (typeof views)[number];
  stage?: WriterOrderTab;
}) {
  const now = useOrderClock();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const query = search.trim().toLowerCase();
  const filtered = rows.filter((row) =>
    (row.code + " " + row.topic + " " + row.subject)
      .toLowerCase()
      .includes(query),
  );
  const size = 12;
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / size) - 1),
  );
  const displayed = filtered.slice(current * size, (current + 1) * size);

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-sans text-2xl font-bold tracking-tight">
            {title}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {filtered.length} {filtered.length === 1 ? "order" : "orders"}
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-500"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Filter orders"
            placeholder="Search order, topic, or subject"
            className="pl-9"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
          />
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <Table>
          <TableHeader className="bg-slate-50">
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Topic</TableHead>
              <TableHead>Writer fee</TableHead>
              <TableHead>
                {view === "available" || stage === "applied"
                  ? "Estimated time"
                  : view === "earnings"
                    ? "Status"
                    : "Writer deadline"}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayed.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="py-10 text-center text-slate-500"
                >
                  {query
                    ? "No orders match your search."
                    : "There are no orders here yet."}
                </TableCell>
              </TableRow>
            )}
            {displayed.map((row) => (
              <TableRow key={row.assignmentId ?? row.code}>
                <TableCell className="py-3 font-semibold text-indigo-800">
                  {row.stage === "closed" ? (
                    row.code
                  ) : (
                    <Link
                      to="/writers"
                      search={{ view, stage, order: row.code }}
                      className="inline-flex items-center gap-1 hover:underline"
                    >
                      {row.code} <ArrowUpRight className="size-3.5" />
                    </Link>
                  )}
                </TableCell>
                <TableCell className="max-w-64 min-w-40 whitespace-normal sm:max-w-md">
                  <p className="break-words font-medium">
                    {row.topic || assignmentTypeLabel(row.type)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {row.subject} ·{" "}
                    {formatOrderLength(
                      row.pages,
                      row.wordCount,
                      row.slideCount,
                    )}
                  </p>
                  {!row.assignmentId && appliedCodes.has(row.code) && (
                    <Badge variant="secondary" className="mt-1">
                      Applied
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="font-semibold tabular-nums">
                  {formatUSD(row.feeCents / 100)}
                </TableCell>
                <TableCell className="text-sm text-slate-600">
                  {view === "earnings" && row.stage ? (
                    writerOrderTabLabels[row.stage]
                  ) : row.writerDeadline &&
                    row.stage &&
                    ["delivered", "approved", "closed"].includes(row.stage) ? (
                    writerOrderTabLabels[row.stage]
                  ) : row.writerDeadline ? (
                    <WriterDue at={row.writerDeadline} now={now} />
                  ) : (
                    formatDeadlineDistance(row.turnaroundMs ?? 0)
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {filtered.length > size && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
          <p>
            Showing {current * size + 1}–
            {Math.min(filtered.length, (current + 1) * size)} of{" "}
            {filtered.length}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={(current + 1) * size >= filtered.length}
              onClick={() => setPage(current + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function WriterDue({ at, now }: { at: string; now: number | null }) {
  if (now === null) return <LocalTime at={at} />;
  const remaining = Date.parse(at) - now;
  return (
    <span
      className={cn(
        "font-medium",
        remaining < 0 ? "text-red-700" : "text-indigo-900",
      )}
    >
      {remaining < 0 ? "Overdue by " : "Due in "}
      {formatDeadlineDistance(Math.abs(remaining))}
    </span>
  );
}
