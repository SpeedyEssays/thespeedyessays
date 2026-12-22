import { Link } from "@tanstack/react-router";
import { ArrowUpRight, BadgeCheck, Star, Wallet } from "lucide-react";
import { SignOut } from "@/components/sign-out";
import { WriterTierBadge } from "@/components/writer-tier-badge";
import {
  writerDisplayId,
  type WriterStatus,
  type WriterTier,
} from "@/lib/writers";

const statusLabels: Record<WriterStatus, string> = {
  active: "Active",
  pending: "Pending review",
  restricted: "Verification required",
  blocked: "Blocked",
};
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  currencyDisplay: "code",
});

export function WriterDashboardBar({
  name,
  writerNumber,
  status,
  tier,
  balanceCents,
  rating,
}: {
  name: string;
  writerNumber: number | null;
  status: WriterStatus;
  tier: WriterTier;
  balanceCents: number;
  rating: number | null;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toUpperCase();

  return (
    <header className="ww-account-bar">
      <Link
        to="/writers"
        search={{ view: "profile" }}
        className="ww-account-profile"
      >
        <span className="ww-account-avatar" aria-hidden="true">
          {initials || "W"}
        </span>
        <span className="ww-account-identity">
          <span className="ww-account-name">Welcome, {name}</span>
          <span className="ww-account-meta">
            {writerNumber !== null && (
              <span>Writer ID {writerDisplayId(writerNumber)}</span>
            )}
            <span className="ww-account-status" data-status={status}>
              <span className="sr-only">Account status </span>
              {statusLabels[status]}
            </span>
          </span>
        </span>
      </Link>
      <dl className="ww-account-metrics" aria-label="Writer account summary">
        <div className="ww-account-metric ww-tier-metric">
          <dt>
            <BadgeCheck size={17} aria-hidden="true" />
            Status
          </dt>
          <dd>
            <WriterTierBadge tier={tier} className="text-sm" />
          </dd>
        </div>
        <div className="ww-account-metric ww-balance-metric">
          <dt>
            <Wallet size={17} aria-hidden="true" />
            Balance
          </dt>
          <dd>
            <Link
              to="/writers"
              search={{ view: "earnings" }}
              title="Open financial overview"
            >
              {usd.format(balanceCents / 100)}
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </dd>
        </div>
        <div className="ww-account-metric">
          <dt title="Average of your 30 most recent rated orders">
            <Star size={17} aria-hidden="true" />
            Rating 30
          </dt>
          <dd>
            <Link
              to="/writers"
              search={{ view: "feedback" }}
              title="Open feedback"
              className={rating === null ? "ww-rating-empty" : undefined}
            >
              {rating === null ? "No ratings yet" : `${Number(rating.toFixed(1))}/5`}
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </dd>
        </div>
      </dl>
      <div className="ww-account-signout">
        <SignOut />
      </div>
    </header>
  );
}
