import { Link } from "@tanstack/react-router";
import { SignOut } from "@/components/sign-out";
import { writerDisplayId, type WriterStatus } from "@/lib/writers";
import { WriterBrand } from "../../writerswave/brand";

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
  balanceCents,
  rating,
  decisions,
}: {
  name: string;
  writerNumber: number | null;
  status: WriterStatus;
  balanceCents: number;
  rating: number | null;
  decisions: { accepted: number; rejected: number };
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toUpperCase();

  return (
    <div className="ww-dashboard-bar">
      <div className="ww-dashboard-brand">
        <WriterBrand href="/writers" />
      </div>
      <dl className="ww-dashboard-metrics" aria-label="Writer account summary">
        <div className="ww-dashboard-metric">
          <dt>Status</dt>
          <dd>
            <span className="ww-summary-pill ww-summary-status">
              {statusLabels[status]}
            </span>
          </dd>
        </div>
        <div className="ww-dashboard-metric">
          <dt>Balance</dt>
          <dd>
            <Link
              to="/writers"
              search={{ view: "earnings" }}
              className="ww-summary-pill ww-summary-balance"
              title="Open financial overview"
            >
              {usd.format(balanceCents / 100)}
            </Link>
          </dd>
        </div>
        <div className="ww-dashboard-metric">
          <dt title="Average of your 15 most recent rated orders">Rating 15</dt>
          <dd>
            <Link
              to="/writers"
              search={{ view: "feedback" }}
              className="ww-summary-pill ww-summary-rating"
              title={rating === null ? "No rated orders yet" : "Open feedback"}
            >
              {rating === null ? (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">No rated orders yet</span>
                </>
              ) : (
                `${rating.toFixed(1)} / 5`
              )}
            </Link>
          </dd>
        </div>
        <div className="ww-dashboard-metric">
          <dt title="Offers accepted and rejected over the last 30 days">
            <span aria-hidden="true">A30/R30</span>
            <span className="sr-only">
              Acceptance and rejection over 30 days
            </span>
          </dt>
          <dd>
            <span
              className="ww-summary-pill ww-summary-decisions"
              title={`${decisions.accepted} accepted, ${decisions.rejected} rejected in the last 30 days`}
            >
              <span aria-hidden="true">
                {decisions.accepted} / {decisions.rejected}
              </span>
              <span className="sr-only">
                {decisions.accepted} accepted and {decisions.rejected} rejected
              </span>
            </span>
          </dd>
        </div>
      </dl>
      <div className="ww-dashboard-account">
        <Link
          to="/writers"
          search={{ view: "profile" }}
          className="ww-dashboard-identity"
          title="Open your profile"
        >
          <div className="min-w-0">
            <p className="truncate font-semibold">Welcome, {name}</p>
            {writerNumber !== null && (
              <p className="text-xs text-slate-600">
                Writer ID {writerDisplayId(writerNumber)}
              </p>
            )}
          </div>
          <span className="ww-dashboard-avatar" aria-hidden="true">
            {initials || "W"}
          </span>
        </Link>
        <div className="ww-dashboard-signout">
          <SignOut />
        </div>
      </div>
    </div>
  );
}
