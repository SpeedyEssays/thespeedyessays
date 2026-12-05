import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  ChevronRight,
  CircleUserRound,
  ClipboardList,
  Clock3,
  RefreshCw,
  RotateCcw,
  Scale,
  Headphones,
  Megaphone,
  MessageSquare,
  Search,
  Star,
  Wallet,
  Waves,
} from "lucide-react";
import { toast } from "sonner";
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
import { WriterOfferActions } from "@/components/writer-offer-actions";
import { WriterOrder } from "@/components/writer-order";
import { WriterProfile } from "@/components/writer-settings";
import { WriterFinancialOverview } from "@/components/writer-financial-overview";
import { WriterLegal } from "@/components/writer-legal";
import { WriterSupportWidget } from "@/components/writer-support";
import { formatDeadlineDistance } from "@/lib/order-deadline";
import {
  writerAccountBlocked,
  writerVerificationRequired,
} from "@/lib/portal-access";
import { handlePortalSessionError } from "@/lib/portal-toasts";
import { writersWaveDeployment } from "@/lib/supabase-config";
import {
  assignmentTypeLabel,
  formatOrderLength,
  formatUSD,
} from "@/lib/pricing";
import { useInboxData } from "@/lib/use-inbox-data";
import { useWriterFinanceUpdates } from "@/lib/use-writer-finance-updates";
import { useOrderClock } from "@/lib/use-portal-clock";
import { cn } from "@/lib/utils";
import {
  getWriterWorkspace,
  markWriterThreadRead,
} from "@/lib/writers.functions";
import { readWriterAnnouncements } from "@/lib/writer-services.functions";
import {
  formatWriterDeadlineDistance,
  writerDisplayId,
  writerChannels,
  writerOrderTabLabels,
  type WriterOrderTab,
} from "@/lib/writers";

import { WriterBrand, WriterCopyright } from "../../writerswave/brand";
import "../../writerswave/design.css";

const views = [
  "available",
  "in-progress",
  "revision",
  "assignments",
  "messages",
  "announcements",
  "feedback",
  "earnings",
  "accounts",
  "profile",
  "legal",
] as const;
const stages = Object.keys(writerOrderTabLabels) as WriterOrderTab[];
const myOrderStages = stages.filter(
  (stage) => stage !== "active" && stage !== "revision",
);
export const writerWorkspaceSearch = z.object({
  view: z.enum(views).optional().catch(undefined),
  stage: z.enum(stages).optional().catch(undefined),
  order: z.string().max(20).optional().catch(undefined),
  chat: z.enum(writerChannels).optional().catch(undefined),
});

type Workspace = Awaited<ReturnType<typeof getWriterWorkspace>>;
type Work = NonNullable<Workspace["work"]>;
type Order = Work["assigned"][number];
type View = (typeof views)[number];

const navigation = [
  { view: "available", label: "Available orders", Icon: BriefcaseBusiness },
  { view: "in-progress", label: "In progress", Icon: Clock3 },
  { view: "revision", label: "On revision", Icon: RotateCcw },
  { view: "assignments", label: "My orders", Icon: ClipboardList },
  { view: "messages", label: "Messages", Icon: MessageSquare },
  { view: "announcements", label: "Announcements", Icon: Megaphone },
  { view: "feedback", label: "Feedback", Icon: Star },
  { view: "earnings", label: "Financial overview", Icon: Wallet },
  { view: "legal", label: "Legal", Icon: Scale },
  { view: "profile", label: "Profile", Icon: CircleUserRound },
] as const;

export function WritersWorkspace({
  initial,
  signedIn,
  blocked,
  search,
}: {
  initial: Workspace | null;
  signedIn?: boolean;
  blocked?: boolean;
  search: z.infer<typeof writerWorkspaceSearch>;
}) {
  const {
    view: requestedView = "available",
    stage: requestedStage = "applied",
    order,
    chat,
  } = search;
  const view =
    requestedView === "assignments" && requestedStage === "active"
      ? "in-progress"
      : requestedView === "assignments" && requestedStage === "revision"
        ? "revision"
        : requestedView;
  const stage =
    requestedStage === "revision" || requestedStage === "active"
      ? "applied"
      : requestedStage;
  const activeView = view === "accounts" ? "earnings" : view;
  const canLoadWorkspace = Boolean(
    initial || (writersWaveDeployment && signedIn),
  );
  const { data, error, refresh, refreshing } = useInboxData(
    getWriterWorkspace,
    15_000,
    canLoadWorkspace,
  );
  const workspace = data ?? initial;
  const watchedWork = workspace?.work;
  const [financeRevision, setFinanceRevision] = useState(0);
  const refreshFinances = useCallback(() => {
    refresh();
    setFinanceRevision((revision) => revision + 1);
  }, [refresh]);
  useWriterFinanceUpdates(Boolean(watchedWork), refreshFinances);
  const sessionBlocked =
    writersWaveDeployment && workspace?.account.status === "blocked";
  const verificationRequired =
    writersWaveDeployment && workspace?.account.status === "restricted";
  useEffect(() => {
    if (sessionBlocked)
      handlePortalSessionError(new Error(writerAccountBlocked));
    if (verificationRequired)
      handlePortalSessionError(new Error(writerVerificationRequired));
  }, [sessionBlocked, verificationRequired]);
  const [supportOpen, setSupportOpen] = useState(false);
  const navigate = useNavigate();
  const seenOffers = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!watchedWork) return;
    const offerIds = watchedWork.assigned.flatMap((item) =>
      item.stage === "offer" && item.assignmentId ? [item.assignmentId] : [],
    );
    const previous = seenOffers.current;
    if (!previous) {
      seenOffers.current = new Set(offerIds);
      return;
    }
    const assigned = offerIds.filter((id) => !previous.has(id));
    offerIds.forEach((id) => previous.add(id));
    if (assigned.length) {
      toast.info(
        assigned.length === 1
          ? "You have a new assignment offer"
          : assigned.length + " new assignment offers",
        {
          action: {
            label: "View offers",
            onClick: () =>
              void navigate({ to: "/writers", search: { view: "messages" } }),
          },
        },
      );
    }
  }, [watchedWork, navigate]);

  if (sessionBlocked || verificationRequired) return null;

  if (!workspace && canLoadWorkspace)
    return (
      <WriterShell signedIn={signedIn}>
        <section className="max-w-lg space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p role="status">
            {error
              ? "Your workspace data couldn’t load."
              : "Loading your dashboard…"}
          </p>
          {error && (
            <Button
              type="button"
              variant="outline"
              onClick={refresh}
              disabled={refreshing}
            >
              Try again
            </Button>
          )}
        </section>
      </WriterShell>
    );

  if (!workspace)
    return (
      <WriterShell signedIn={signedIn}>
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
              Find assignments, submit work for editorial review, and track your
              earnings in one workspace.
            </p>
          </div>
          <div className="flex flex-col justify-center p-8 sm:p-11">
            <h2 className="font-sans text-2xl font-bold tracking-tight">
              Writer access
            </h2>
            {blocked && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                Your account is blocked. Contact your team.
              </p>
            )}
            {signedIn ? (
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
                    <a href="/account?next=%2Fwriters">
                      Writer sign in <ArrowUpRight />
                    </a>
                  </Button>
                  <Button variant="outline" asChild>
                    <a href="/account?next=%2Fwriters&signup=true">
                      Create an account
                    </a>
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
      <WriterShell
        signedIn
        name={workspace.account.name}
        writerNumber={workspace.account.writerNumber}
      >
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
              ? "Contact the WritersWave team about restoring access."
              : "You can browse orders and apply after the team activates your writer account."}
          </p>
        </section>
      </WriterShell>
    );

  const work = workspace.work;
  const inProgress = work.assigned.filter((item) => item.stage === "active");
  const revisions = work.assigned.filter((item) => item.stage === "revision");
  const inReview = work.assigned.filter(
    (item) => item.stage === "review",
  ).length;
  const openAssignments = inProgress.length + revisions.length + inReview;
  const stageRows =
    stage === "applied"
      ? work.applied
      : work.assigned.filter((item) => item.stage === stage);

  const offers = work.assigned.filter((item) => item.stage === "offer");
  const unreadAnnouncements = work.announcements.filter(
    (item) => item.unread,
  ).length;
  const counts: Partial<Record<View, number>> = {
    available: work.market.length,
    "in-progress": inProgress.length,
    revision: revisions.length,
    assignments: offers.length + inReview,
    messages: work.messageCount,
    announcements: unreadAnnouncements,
  };

  return (
    <WriterShell
      signedIn
      name={workspace.account.name}
      writerNumber={workspace.account.writerNumber}
    >
      <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-3 lg:sticky lg:top-5">
          <nav
            aria-label="Writer workspace"
            className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:flex-col lg:overflow-visible"
          >
            {navigation.map(({ view: destination, label, Icon }) => (
              <Link
                to="/writers"
                search={{ view: destination }}
                key={destination}
                aria-current={activeView === destination ? "page" : undefined}
                aria-label={
                  destination === "messages" && counts.messages
                    ? "Messages, " + counts.messages + " notifications"
                    : undefined
                }
                className={cn(
                  "inline-flex min-h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-indigo-600 lg:min-h-11",
                  activeView === destination
                    ? "bg-indigo-100 text-indigo-950"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-950",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1">{label}</span>
                {!!counts[destination] && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-xs font-bold tabular-nums",
                      destination === "messages"
                        ? "bg-indigo-700 text-white"
                        : "bg-slate-100 text-slate-800",
                    )}
                  >
                    {counts[destination]}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          <button
            type="button"
            className="hidden w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-semibold text-indigo-900 hover:bg-indigo-50 lg:flex"
            onClick={() => setSupportOpen(true)}
          >
            <Headphones className="size-4" aria-hidden="true" />
            Writer Support
            <ChevronRight className="ml-auto size-4" aria-hidden="true" />
          </button>
        </aside>
        <div className="min-w-0 space-y-5">
          {error && (
            <p
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"
            >
              Live order updates are temporarily unavailable. Retrying…
            </p>
          )}
          {order ? (
            <>
              <Link
                to="/writers"
                search={{ view, stage }}
                className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-800 hover:underline"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />{" "}
                {navigation.find((item) => item.view === activeView)?.label}
              </Link>
              <WriterOrder
                key={order}
                code={order}
                chat={chat}
                onChange={refresh}
                onApplied={() => {
                  refresh();
                  toast.success("Application sent.");
                  void navigate({
                    to: "/writers",
                    search: { view: "available" },
                    replace: true,
                  });
                }}
                onDecline={() =>
                  void navigate({
                    to: "/writers",
                    search: { view: "messages" },
                  })
                }
              />
            </>
          ) : (
            <>
              {view === "available" && (
                <>
                  <section className="ww-cover rounded-2xl px-5 py-5 text-white sm:px-6 sm:py-6">
                    <h1 className="ww-workspace-title wrap-anywhere text-3xl font-semibold sm:text-4xl">
                      Welcome, {workspace.account.name}
                    </h1>
                  </section>
                  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    <Metric
                      label="Available orders"
                      value={work.market.length}
                    />
                    <Metric
                      label="Active assignments"
                      value={openAssignments}
                    />
                    <Metric
                      label="Available balance"
                      value={formatUSD(work.balanceCents / 100)}
                      positive
                    />
                    <Metric
                      label="Rating 30"
                      value={
                        work.rating30.average === null
                          ? "—"
                          : work.rating30.average.toFixed(1) + " / 5"
                      }
                    />
                  </div>
                  <OrderList
                    title="Available orders"
                    rows={work.market}
                    view={view}
                    onRefresh={refresh}
                    refreshing={refreshing}
                  />
                </>
              )}
              {view === "in-progress" && (
                <OrderList
                  key="in-progress"
                  title="In progress"
                  rows={inProgress}
                  view={view}
                  onRefresh={refresh}
                  refreshing={refreshing}
                />
              )}
              {view === "revision" && (
                <OrderList
                  key="on-revision"
                  title="On revision"
                  rows={revisions}
                  view={view}
                  onRefresh={refresh}
                  refreshing={refreshing}
                />
              )}
              {view === "assignments" && (
                <section className="space-y-4">
                  <h1 className="font-sans text-2xl font-bold">My orders</h1>
                  <nav
                    className="flex flex-wrap gap-2"
                    aria-label="Order status"
                  >
                    {myOrderStages.map((key) => {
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
                              ? "bg-indigo-700 text-white hover:bg-indigo-800"
                              : "bg-white"
                          }
                        >
                          <Link
                            to="/writers"
                            search={{ view: "assignments", stage: key }}
                            aria-current={key === stage ? "page" : undefined}
                          >
                            {writerOrderTabLabels[key]}{" "}
                            <span className="tabular-nums opacity-85">
                              {count}
                            </span>
                          </Link>
                        </Button>
                      );
                    })}
                  </nav>
                  <OrderList
                    key={stage}
                    title={writerOrderTabLabels[stage]}
                    rows={stageRows}
                    view={view}
                    stage={stage}
                    onRefresh={refresh}
                    refreshing={refreshing}
                  />
                </section>
              )}
              {view === "messages" && (
                <WriterMessages
                  offers={offers}
                  messages={work.messages}
                  onAnswered={refresh}
                />
              )}
              {view === "announcements" && (
                <WriterAnnouncements
                  rows={work.announcements}
                  onRead={refresh}
                />
              )}
              {view === "feedback" && (
                <WriterFeedback rows={work.feedback} rating={work.rating30} />
              )}
              {activeView === "earnings" && (
                <WriterFinancialOverview
                  key={view}
                  initialTab={view === "accounts" ? "accounts" : "current"}
                  pendingCents={work.deliveredCents}
                  financeRevision={financeRevision}
                  onChange={refresh}
                  onSupport={() => setSupportOpen(true)}
                />
              )}
              {view === "profile" && (
                <WriterProfile account={workspace.account} onChange={refresh} />
              )}
              {view === "legal" && (
                <WriterLegal onSupport={() => setSupportOpen(true)} />
              )}
            </>
          )}
        </div>
      </div>
      <WriterSupportWidget open={supportOpen} onOpenChange={setSupportOpen} />
    </WriterShell>
  );
}

function WriterMessages({
  offers,
  messages,
  onAnswered,
}: {
  offers: Order[];
  messages: Work["messages"];
  onAnswered: () => void;
}) {
  const now = useOrderClock();
  const offerById = new Map(offers.map((offer) => [offer.assignmentId, offer]));
  const noticeIds = new Set(
    messages
      .filter((message) => message.assignmentNotice)
      .map((message) => message.assignmentId),
  );
  const unreadOffers = offers.filter(
    (offer) => offer.assignmentId && !noticeIds.has(offer.assignmentId),
  );
  const rows = messages.filter(
    (message) =>
      !message.assignmentNotice || offerById.has(message.assignmentId),
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-sans text-2xl font-bold">Messages</h1>
        {offers.length > 0 && (
          <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-900">
            {offers.length} awaiting confirmation
          </span>
        )}
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <Table className="min-w-[650px]">
          <TableHeader className="bg-slate-50">
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>From</TableHead>
              <TableHead>Message</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!rows.length && !unreadOffers.length && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-10 text-center text-slate-600"
                >
                  You’re caught up.
                </TableCell>
              </TableRow>
            )}
            {rows.map((message) => {
              const offer = message.assignmentNotice
                ? offerById.get(message.assignmentId)
                : undefined;
              return (
                <TableRow
                  key={message.id}
                  className={offer ? "bg-indigo-50/60" : undefined}
                >
                  <TableCell className="align-top">
                    <Link
                      to="/writers"
                      search={{
                        view: "messages",
                        order: message.code,
                        chat: message.channel,
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-indigo-800 hover:underline"
                      aria-label={`Open messages for ${message.code}`}
                    >
                      {message.code}{" "}
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </TableCell>
                  <TableCell className="align-top text-slate-700">
                    {message.from}
                  </TableCell>
                  <TableCell className="min-w-56 whitespace-normal">
                    {offer ? (
                      <details
                        onToggle={(event) => {
                          if (!event.currentTarget.open || !message.unread)
                            return;
                          void markWriterThreadRead({
                            data: {
                              assignmentId: message.assignmentId,
                              channel: message.channel,
                              through: message.id,
                              only: true,
                            },
                          })
                            .then(onAnswered)
                            .catch(() => {});
                        }}
                      >
                        <summary className="cursor-pointer font-semibold text-indigo-900">
                          Order assigned
                        </summary>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                          {message.body}
                        </p>
                      </details>
                    ) : (
                      <>
                        <p className="line-clamp-2 wrap-anywhere text-sm text-slate-700">
                          {message.body}
                        </p>
                        <span className="text-xs font-medium text-indigo-800">
                          {message.unread} unread
                        </span>
                      </>
                    )}
                    {offer && (
                      <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-700">
                        <span>Price {formatUSD(offer.feeCents / 100)}</span>
                        {offer.writerDeadline && (
                          <WriterDue at={offer.writerDeadline} now={now} />
                        )}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="align-top text-xs text-slate-600">
                    <LocalTime at={message.at} />
                  </TableCell>
                  <TableCell className="align-top">
                    {offer ? (
                      <WriterOfferActions
                        assignmentId={message.assignmentId}
                        onAnswered={onAnswered}
                      />
                    ) : (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          to="/writers"
                          search={{
                            view: "messages",
                            order: message.code,
                            chat: message.channel,
                          }}
                        >
                          Reply
                        </Link>
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {unreadOffers.map((offer) => (
              <TableRow key={offer.assignmentId} className="bg-indigo-50/60">
                <TableCell>
                  <Link
                    to="/writers"
                    search={{ view: "messages", order: offer.code }}
                    className="font-semibold text-indigo-800 hover:underline"
                  >
                    {offer.code}
                  </Link>
                </TableCell>
                <TableCell>Support</TableCell>
                <TableCell>Order assigned</TableCell>
                <TableCell>
                  {offer.assignedAt && <LocalTime at={offer.assignedAt} />}
                </TableCell>
                <TableCell>
                  {offer.assignmentId && (
                    <WriterOfferActions
                      assignmentId={offer.assignmentId}
                      onAnswered={onAnswered}
                    />
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function WriterAnnouncements({
  rows,
  onRead,
}: {
  rows: Work["announcements"];
  onRead: () => void;
}) {
  const [pending, setPending] = useState(false);
  async function markRead() {
    if (!rows[0]) return;
    setPending(true);
    try {
      await readWriterAnnouncements({ data: { through: rows[0].id } });
      onRead();
    } catch {
      toast.error("Couldn’t mark announcements as read. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-sans text-2xl font-bold">Announcements</h1>
        {rows.some((row) => row.unread) && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => void markRead()}
          >
            Mark all as read
          </Button>
        )}
      </div>
      {rows.length ? (
        rows.map((row) => (
          <article
            key={row.id}
            className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="wrap-anywhere font-sans text-lg font-bold">
                {row.title}{" "}
                {row.unread && <Badge variant="secondary">New</Badge>}
              </h2>
              <LocalTime at={row.at} className="text-sm text-slate-600" />
            </div>
            <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {row.body}
            </p>
          </article>
        ))
      ) : (
        <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          No announcements yet.
        </p>
      )}
    </section>
  );
}

function WriterFeedback({
  rows,
  rating,
}: {
  rows: Work["feedback"];
  rating: Work["rating30"];
}) {
  return (
    <section className="space-y-4">
      <h1 className="font-sans text-2xl font-bold">Feedback</h1>
      <div className="flex items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
        <Star className="size-6 shrink-0 text-indigo-800" aria-hidden="true" />
        <div>
          <h2 className="font-sans font-bold text-indigo-950">
            Rating 30{" "}
            {rating.average !== null && (
              <span className="ml-1 tabular-nums">
                {rating.average.toFixed(1)} / 5
              </span>
            )}
          </h2>
          <p className="text-sm text-indigo-900">
            {rating.count
              ? "Average of your " +
                rating.count +
                " most recent rated " +
                (rating.count === 1 ? "order." : "orders.")
              : "Your rating appears after a customer rates your work."}
          </p>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <Table>
          <TableHeader className="bg-slate-50">
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Rating</TableHead>
              <TableHead>Comments</TableHead>
              <TableHead>Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="py-10 text-center text-slate-600"
                >
                  No customer feedback yet.
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.code}>
                <TableCell className="max-w-52 min-w-36 whitespace-normal">
                  <Link
                    to="/writers"
                    search={{ view: "feedback", order: row.code }}
                    className="font-semibold text-indigo-800 hover:underline"
                  >
                    {row.code}
                  </Link>
                  <p className="wrap-anywhere text-xs text-slate-600">
                    {row.topic}
                  </p>
                </TableCell>
                <TableCell className="font-semibold tabular-nums">
                  {row.rating} / 5
                </TableCell>
                <TableCell className="max-w-80 min-w-44 wrap-anywhere whitespace-pre-wrap">
                  {row.comment || "—"}
                </TableCell>
                <TableCell>
                  <LocalTime at={row.at} className="text-xs text-slate-600" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function WriterShell({
  children,
  name,
  signedIn,
  writerNumber,
}: {
  children: ReactNode;
  name?: string;
  signedIn?: boolean;
  writerNumber?: number | null;
}) {
  return (
    <div className="ww-workspace">
      <header>
        <div className="mx-auto flex min-h-20 max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-4 sm:px-7">
          <WriterBrand href="/writers" />
          {signedIn && (
            <div className="flex items-center gap-3 text-sm">
              {name && (
                <div className="text-right text-slate-100">
                  <p className="max-w-28 truncate font-medium sm:max-w-48">
                    {name}
                  </p>
                  {writerNumber != null && (
                    <p className="text-xs text-slate-300">
                      Writer ID: {writerDisplayId(writerNumber)}
                    </p>
                  )}
                </div>
              )}
              <SignOut />
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-[88rem] px-4 pt-5 pb-20 sm:px-7 sm:pt-7">
        {children}
      </main>
      <WriterCopyright />
    </div>
  );
}

function Metric({
  label,
  value,
  positive = false,
}: {
  label: string;
  value: string | number;
  positive?: boolean;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-2xl border px-4 py-3 shadow-sm",
        positive
          ? "border-emerald-200 bg-emerald-50"
          : "border-slate-200 bg-white",
      )}
    >
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p
        className={cn(
          "mt-1 text-xl font-bold tracking-tight tabular-nums sm:text-2xl",
          positive && "text-emerald-900",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function OrderList({
  title,
  rows,
  view,
  stage,
  onRefresh,
  refreshing,
}: {
  title: string;
  rows: Order[];
  view: View;
  stage?: WriterOrderTab;
  onRefresh: () => void;
  refreshing: boolean;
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
  const [size, setSize] = useState(20);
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
        <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
          <Button
            type="button"
            variant="outline"
            onClick={onRefresh}
            disabled={refreshing}
            aria-busy={refreshing}
          >
            <RefreshCw
              aria-hidden="true"
              className={refreshing ? "motion-safe:animate-spin" : undefined}
            />
            {refreshing ? "Refreshing…" : "Refresh orders"}
          </Button>
          <label className="grid gap-1 text-xs font-semibold text-slate-700">
            Orders per page
            <select
              value={size}
              onChange={(event) => {
                setSize(Number(event.target.value));
                setPage(0);
              }}
              className="h-9 rounded-md border bg-white px-2 text-sm"
            >
              {[20, 30, 50, 100].map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <div className="relative min-w-40 flex-1 sm:w-56">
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
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <Table>
          <TableHeader className="bg-slate-50">
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Topic</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Deadline</TableHead>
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
                </TableCell>
                <TableCell className="font-semibold tabular-nums">
                  {formatUSD(row.feeCents / 100)}
                </TableCell>
                <TableCell className="text-sm text-slate-600">
                  {row.writerDeadline &&
                  row.stage &&
                  ["delivered", "approved", "closed"].includes(row.stage) ? (
                    writerOrderTabLabels[row.stage]
                  ) : row.writerDeadline ? (
                    <WriterDue at={row.writerDeadline} now={now} />
                  ) : row.overdue ? (
                    <span className="font-semibold text-red-700">Overdue</span>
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
        remaining <= 0 ? "text-red-700" : "text-emerald-800",
      )}
    >
      {remaining <= 0 ? "Overdue by " : "Due in "}
      {formatWriterDeadlineDistance(Math.abs(remaining))}
    </span>
  );
}
