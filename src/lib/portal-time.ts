const DAY_MS = 86_400_000;
const PORTAL_TIME_ZONE = "America/New_York";
export const portalMonthLabels = [
  "Jan",
  "Feb",
  "March",
  "April",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sept",
  "Oct",
  "Nov",
  "Dec",
] as const;
const portalTime = new Intl.DateTimeFormat("en-US", {
  timeZone: PORTAL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const portalYear = new Intl.DateTimeFormat("en-US", {
  timeZone: PORTAL_TIME_ZONE,
  year: "numeric",
});

export function getCurrentPortalYear() {
  return portalYear.format(Date.now());
}

function timeParts(at: string | number) {
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return null;
  return Object.fromEntries(
    portalTime.formatToParts(date).map(({ type, value }) => [type, value]),
  );
}

export function formatPortalTimestamp(at: string) {
  const parts = timeParts(at);
  if (!parts) return null;
  const { year, month, day, hour, minute } = parts;
  const monthLabel = portalMonthLabels[Number(month) - 1];
  return `${hour}:${minute} ${day}/${monthLabel}/${year}`;
}

export function formatPortalDeadlineInput(at: string | number | null) {
  const parts = at === null ? null : timeParts(at);
  if (!parts) return "";
  const { year, month, day, hour, minute } = parts;
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

export function parsePortalDeadlineInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const wallTime = Date.parse(`${value}Z`);
  if (!Number.isFinite(wallTime)) return null;

  // Test the offsets on either side of a clock change. A repeated hour uses
  // its first occurrence, and a skipped hour has no matching instant.
  for (const nearby of [wallTime - DAY_MS, wallTime + DAY_MS]) {
    const offset = Date.parse(`${formatPortalDeadlineInput(nearby)}Z`) - nearby;
    const instant = wallTime - offset;
    if (formatPortalDeadlineInput(instant) === value)
      return new Date(instant).toISOString();
  }
  return null;
}

const relativeTime = new Intl.RelativeTimeFormat("en-US", {
  numeric: "always",
});

export function formatMessageAge(sentAt: number, now: number) {
  const elapsed = now - sentAt;
  if (!Number.isFinite(elapsed) || elapsed >= DAY_MS) return null;
  const seconds = Math.floor(elapsed / 1_000);
  if (seconds < 1) return "Just now";
  if (seconds < 60) return relativeTime.format(-seconds, "second");
  if (seconds < 3_600)
    return relativeTime.format(-Math.floor(seconds / 60), "minute");
  return relativeTime.format(-Math.floor(seconds / 3_600), "hour");
}
