import { formatDeadlineDistance } from "./order-deadline";

export const writerRegistrationPortal = "writerswave";
export const writerStatuses = [
  "pending",
  "active",
  "restricted",
  "blocked",
] as const;
export type WriterStatus = (typeof writerStatuses)[number];
export type WriterDecision = "offered" | "accepted" | "rejected";

export const writerRejectionReasons = [
  "complexity",
  "deadline",
  "other",
] as const;
export type WriterRejectionReason = (typeof writerRejectionReasons)[number];
export const writerRejectionLabels: Record<WriterRejectionReason, string> = {
  complexity: "Order is too complex",
  deadline: "Deadline is too short",
  other: "Other reason",
};

export const writerPayoutMethods = ["payoneer", "paypal", "skrill"] as const;
export type WriterPayoutMethod = (typeof writerPayoutMethods)[number];
export const writerPayoutLabels: Record<WriterPayoutMethod, string> = {
  payoneer: "Payoneer",
  paypal: "PayPal",
  skrill: "Skrill",
};

export const writerTicketCategories = [
  "application-review",
  "account-verification",
  "payout",
  "order",
  "account",
  "other",
  "writer-manager",
] as const;
export type WriterTicketCategory = (typeof writerTicketCategories)[number];
export const writerTicketLabels: Record<WriterTicketCategory, string> = {
  "application-review": "Application review",
  "account-verification": "Account verification",
  payout: "Payout details",
  order: "Order concern",
  account: "Account help",
  other: "Other",
  "writer-manager": "Writer Manager",
};

export function writerRating(ratings: readonly number[], limit: 15 | 30) {
  const recent = ratings.slice(0, limit);
  return {
    count: recent.length,
    average: recent.length
      ? recent.reduce((sum, rating) => sum + rating, 0) / recent.length
      : null,
  };
}

export function writerOfferDecisions30(
  assignments: ReadonlyArray<{
    decision: WriterDecision;
    decidedAt: Date | null;
  }>,
  now: Date,
) {
  const latest = now.getTime();
  const cutoff = latest - 30 * 24 * 60 * 60 * 1_000;
  let accepted = 0;
  let rejected = 0;
  for (const { decision, decidedAt } of assignments) {
    if (!decidedAt) continue;
    const time = decidedAt.getTime();
    if (!(time >= cutoff && time <= latest)) continue;
    if (decision === "accepted") accepted++;
    if (decision === "rejected") rejected++;
  }
  return { accepted, rejected };
}

export const writerGreeting = "Dear Writer,";

export function withoutWriterGreeting(body: string) {
  return body
    .trim()
    .replace(/^(?:dear[ \t]+writer[ \t]*(?:[,:]|(?=\r?\n|$))\s*)+/i, "");
}

export function greetWriter(body: string) {
  return writerGreeting + "\n\n" + withoutWriterGreeting(body);
}

export const writerFileKinds = [
  "draft",
  "final",
  "material",
  "inspection",
  "originality",
] as const;
export type WriterFileKind = (typeof writerFileKinds)[number];
export const writerFileLabels: Record<WriterFileKind, string> = {
  draft: "Draft",
  final: "Final submission",
  material: "Supporting material",
  inspection: "Inspection report",
  originality: "Originality report",
};

export function isWriterReport(
  kind: WriterFileKind,
): kind is "inspection" | "originality" {
  return kind === "inspection" || kind === "originality";
}

export const writerChannels = ["team", "client"] as const;
export type WriterChannel = (typeof writerChannels)[number];

export const openWriterOrderStatuses = [
  "awaiting-payment",
  "paid",
  "writer-assigned",
  "in-progress",
  "draft-ready",
  "revision",
];

export const writerOrderTabLabels = {
  applied: "Applied",
  offer: "Awaiting confirmation",
  active: "In progress",
  revision: "On revision",
  review: "In staff review",
  delivered: "Delivered",
  approved: "Approved",
  closed: "Closed",
} as const;
export type WriterOrderTab = keyof typeof writerOrderTabLabels;

export function writerFeeCents(orderPriceCents: number) {
  return Math.round((orderPriceCents * 2) / 5);
}

export function writerCustomerChatOpen(orderStatus: string) {
  return orderStatus !== "approved" && orderStatus !== "cancelled";
}

export function writerTurnaroundMs(customerDueAt: Date, now: Date) {
  return Math.max(0, Math.floor((customerDueAt.getTime() - now.getTime()) / 5));
}

export function assignedWriterDeadline(customerDueAt: Date, assignedAt: Date) {
  if (customerDueAt <= assignedAt) return customerDueAt;
  return new Date(
    assignedAt.getTime() + writerTurnaroundMs(customerDueAt, assignedAt),
  );
}

export function writerOrderTab(
  orderStatus: string,
  released: boolean,
  submitted: boolean,
  decision: WriterDecision = "accepted",
): WriterOrderTab {
  if (released || orderStatus === "cancelled" || decision === "rejected")
    return "closed";
  if (decision === "offered" && openWriterOrderStatuses.includes(orderStatus))
    return "offer";
  if (decision === "offered") return "closed";
  if (orderStatus === "approved") return "approved";
  if (orderStatus === "completed") return "delivered";
  if (orderStatus === "revision") return "revision";
  return submitted ? "review" : "active";
}

export const writerLateGraceMs = 20 * 60_000;

export function formatWriterDeadlineDistance(milliseconds: number) {
  if (milliseconds >= 3_600_000) return formatDeadlineDistance(milliseconds);
  const seconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

export function writerDisplayId(number: number) {
  return `WW-${number}`;
}
