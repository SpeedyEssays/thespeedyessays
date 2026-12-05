import {
  lazy,
  Suspense,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowUpRight,
  RefreshCw,
  Search,
  Star,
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
import { WriterDashboardBar } from "@/components/writer-dashboard-bar";
import {
  WriterDashboardNav,
  writerWorkspaceNavLabel,
} from "@/components/writer-dashboard-nav";
import { WriterSupportWidget } from "@/components/writer-support";
import { formatDeadlineDistance } from "@/lib/order-deadline";
import {
  writerAccountBlocked,
  writerVerificationRequired,
} from "@/lib/portal-access";
import { handlePortalSessionError } from "@/lib/portal-toasts";
import {
  defaultWriterGuideTopic,
  writerGuideTopicIds,
} from "@/lib/writer-guide-topics";
import { writersWaveDeployment } from "@/lib/supabase-config";
import {
  assignmentTypeLabel,
  formatOrderLength,
  formatUSD,
} from "@/lib/pricing";
import { useInboxData } from "@/lib/use-inbox-data";
import { useVisibleActivity } from "@/lib/use-customer-activity";
import { useWriterFinanceUpdates } from "@/lib/use-writer-finance-updates";
import { useOrderClock } from "@/lib/use-portal-clock";
import { cn } from "@/lib/utils";
import {
  getWriterWorkspace,
  markWriterThreadRead,
} from "@/lib/writers.functions";
import { readWriterAnnouncements } from "@/lib/writer-services.functions";
import { recordWriterActivity } from "@/lib/writer-presence.functions";
import {
  formatWriterDeadlineDistance,
  writerDisplayId,
  writerChannels,
  writerOrderTabLabels,
  writerTierDetails,
  type WriterOrderTab,
} from "@/lib/writers";

import { WriterBrand, WriterCopyright } from "../../writerswave/brand";
import "../../writerswave/design.css";

const WriterGuide = lazy(() => import("@/components/writer-guide"));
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
  "guide",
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
  guide: z.enum(writerGuideTopicIds).optional().catch(undefined),
});

type Workspace = Awaited<ReturnType<typeof getWriterWorkspace>>;
type Work = NonNullable<Workspace["work"]>;
type Order = Work["assigned"][number];
type View = (typeof views)[number];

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
    guide = defaultWriterGuideTopic,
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
  useVisibleActivity(recordWriterActivity, Boolean(watchedWork));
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
  const writerLevel = workspace?.account.tier;
  const tierRevision = workspace?.account.tierRevision;
  const seenTierRevision = useRef<number | null>(null);
  useEffect(() => {
    if (!watchedWork || !writerLevel || tierRevision === undefined) return;
    const previous = seenTierRevision.current;
    seenTierRevision.current = tierRevision;
    if (previous === null || previous === tierRevision) return;
    toast.info(
      `Your writer level is now ${writerTierDetails[writerLevel].label}.`,
      {
        description:
          "Review updated prices and reapply for the orders you want.",
        action: {
          label: "Available orders",
          onClick: () =>
            void navigate({ to: "/writers", search: { view: "available" } }),
        },
      },
    );
  }, [navigate, tierRevision, watchedWork, writerLevel]);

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
    <div className="ww-workspace ww-dashboard">
      <a className="ww-skip-link" href="#writer-workspace-main">
        Skip to workspace content
      </a>
      <WriterDashboardNav
        activeView={activeView}
        guide={guide}
        counts={counts}
        onSupport={() => setSupportOpen(true)}
      />
      <div className="ww-dashboard-body">
        <WriterDashboardBar
          name={workspace.account.name}
          writerNumber={workspace.account.writerNumber}
          status={workspace.account.status}
          tier={workspace.account.tier}
          balanceCents={work.balanceCents}
          rating={work.rating30.average}
        />
        <main
          className="ww-dashboard-main"
          id="writer-workspace-main"
          tabIndex={-1}
        >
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
                {writerWorkspaceNavLabel(activeView)}
              </Link>
              <WriterOrder
                key={order}
                code={order}
                chat={chat}
                tierRevision={workspace.account.tierRevision}
                onChange={refresh}
                onApplied={() => {
                  refresh();
                  toast.success("Application sent.");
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
                <OrderList
                  title="Available orders"
                  rows={work.market}
                  view={view}
                  onRefresh={refresh}
                  refreshing={refreshing}
                />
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
              {view === "guide" && (
                <Suspense
                  fallback={<p role="status">Loading the Writing Guide…</p>}
                >
                  <WriterGuide topic={guide} />
                </Suspense>
              )}
              {view === "legal" && (
                <WriterLegal onSupport={() => setSupportOpen(true)} />
              )}
            </>
          )}
        </main>
        <WriterCopyright />
      </div>
      <WriterSupportWidget open={supportOpen} onOpenChange={setSupportOpen} />
    </div>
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
  const titleId = useId();
  const Title = stage ? "h2" : "h1";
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
    <section className="ww-order-list" aria-labelledby={titleId}>
      <div className="ww-order-list-heading">
        <Title
          id={titleId}
          className={stage ? "ww-order-stage-heading" : "ww-page-heading"}
        >
          {title}
        </Title>
        <p>
          {filtered.length} {filtered.length === 1 ? "order" : "orders"}
        </p>
      </div>
      <div className="ww-order-tools">
        <label className="ww-order-search">
          <span>Search orders</span>
          <span className="relative block">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder="Order number, topic, or subject"
              className="h-11 bg-white pl-10"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
            />
          </span>
        </label>
        <label className="ww-order-page-size">
          <span>Orders per page</span>
          <select
            value={size}
            onChange={(event) => {
              setSize(Number(event.target.value));
              setPage(0);
            }}
            className="h-11 rounded-md border bg-white px-3 text-sm"
          >
            {[20, 30, 50, 100].map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          variant="outline"
          className="ww-order-refresh h-11 bg-white"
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
      </div>
      {displayed.length ? (
        <ul className="ww-order-results" role="list" aria-labelledby={titleId}>
          {displayed.map((row) => {
            const terminalStatus =
              row.stage === "delivered" ||
              row.stage === "approved" ||
              row.stage === "closed"
                ? writerOrderTabLabels[row.stage]
                : null;
            const topic = row.topic || assignmentTypeLabel(row.type);
            const description = (
              <span className="ww-order-description">
                <span className="ww-order-code">{row.code}</span>
                <span className="ww-order-topic">{topic}</span>
              </span>
            );
            return (
              <li className="ww-order-card" key={row.assignmentId ?? row.code}>
                <div className="ww-order-details">
                  {row.stage === "closed" ? (
                    description
                  ) : (
                    <Link
                      to="/writers"
                      search={{ view, stage, order: row.code }}
                      className="ww-order-link"
                    >
                      {description}
                      <ArrowUpRight size={18} aria-hidden="true" />
                    </Link>
                  )}
                  <p className="ww-order-meta">
                    <span className="ww-order-subject">{row.subject}</span>
                    <span>
                      {formatOrderLength(
                        row.pages,
                        row.wordCount,
                        row.slideCount,
                      )}
                    </span>
                  </p>
                </div>
                <dl className="ww-order-summary">
                  <div>
                    <dt>Price</dt>
                    <dd>{formatUSD(row.feeCents / 100)}</dd>
                  </div>
                  <div>
                    <dt>{terminalStatus ? "Status" : "Deadline"}</dt>
                    <dd>
                      {terminalStatus ? (
                        terminalStatus
                      ) : row.writerDeadline ? (
                        <WriterDue at={row.writerDeadline} now={now} />
                      ) : row.overdue ? (
                        <span className="text-red-700">Overdue</span>
                      ) : (
                        formatDeadlineDistance(row.turnaroundMs ?? 0)
                      )}
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="ww-order-empty" role="status">
          {query
            ? "No orders match your search."
            : "There are no orders here yet."}
        </p>
      )}
      {filtered.length > size && (
        <div className="ww-order-pagination">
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
