import { formatPortalDeadlineInput, portalMonthLabels } from "./portal-time";

export const minimumWriterPayout = 10_000;
export const payoutProcessingDays = 5;
export const writerFinanceKinds = [
  "earning",
  "price-increase",
  "price-correction",
  "tip",
  "bonus",
  "fine",
  "fine-reversal",
] as const;
export type WriterFinanceKind = (typeof writerFinanceKinds)[number];
export type WriterPayoutStatus = "requested" | "sent" | "declined";

export const writerFinanceLabels: Record<WriterFinanceKind, string> = {
  earning: "Order earnings",
  "price-increase": "Agreed price increase",
  "price-correction": "Writer price correction",
  tip: "Customer tip",
  bonus: "Bonus",
  fine: "Fine",
  "fine-reversal": "Fine reversed",
};
export const writerPayoutStatusLabels: Record<WriterPayoutStatus, string> = {
  requested: "Requested",
  sent: "Sent",
  declined: "Declined",
};

export const writerFineRules = {
  conduct: {
    label: "Conduct or misleading updates",
    cap: "$1",
    help: "Repeated failure to respond after three documented attempts, spamming, or unprofessional communication.",
  },
  quality: {
    label: "Instructions or quality",
    cap: "15%",
    help: "Material errors, missed requirements, or a clarification raised too late to resolve the issue.",
  },
  late: {
    label: "Lateness",
    cap: "25%",
    help: "Work remained outstanding beyond the 20-minute period after the deadline.",
  },
  withdrawal: {
    label: "Late withdrawal",
    cap: "50%",
    help: "The writer withdrew an accepted assignment after more than half the allotted time had elapsed.",
  },
  originality: {
    label: "Originality",
    cap: "50%",
    help: "Evidence shows plagiarism, fabricated sources, or other material originality issues.",
  },
  refund: {
    label: "Verified customer refund",
    cap: "100%",
    help: "A documented issue with the work resulted in a customer refund. The fine is limited to the amount refunded and the writer’s order price.",
  },
} as const;
export type WriterFineRule = keyof typeof writerFineRules;

export function writerFineCap(
  rule: WriterFineRule,
  orderPrice: number,
  refunded: number,
) {
  switch (rule) {
    case "conduct":
      return Math.min(orderPrice, 100);
    case "quality":
      return Math.floor((orderPrice * 15) / 100);
    case "late":
      return Math.floor(orderPrice / 4);
    case "withdrawal":
    case "originality":
      return Math.floor(orderPrice / 2);
    case "refund":
      return Math.min(orderPrice, refunded);
  }
}

export function formatWriterPaymentDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return `${portalMonthLabels[month - 1]} ${day}, ${year}`;
}

export function writerPayoutSchedule(now: Date = new Date()) {
  const today = formatPortalDeadlineInput(now.getTime()).slice(0, 10);
  const [year, month, day] = today.split("-").map(Number);
  const next = new Date(
    Date.UTC(
      year,
      month - 1 + (day >= 18 ? 1 : 0),
      day >= 4 && day < 18 ? 18 : 4,
    ),
  );
  const estimated = new Date(Date.UTC(year, month - 1, day));
  for (let days = 0; days < payoutProcessingDays;) {
    estimated.setUTCDate(estimated.getUTCDate() + 1);
    const weekday = estimated.getUTCDay();
    if (weekday > 0 && weekday < 6) days += 1;
  }

  return {
    open: day === 4 || day === 18,
    nextOn: next.toISOString().slice(0, 10),
    expectedOn: estimated.toISOString().slice(0, 10),
  };
}
