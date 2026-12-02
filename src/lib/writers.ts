export const writerRegistrationPortal = "writerswave";
export const writerStatuses = ["pending", "active", "blocked"] as const;
export type WriterStatus = (typeof writerStatuses)[number];

export const writerFileKinds = ["draft", "final", "material"] as const;
export type WriterFileKind = (typeof writerFileKinds)[number];
export const writerFileLabels: Record<WriterFileKind, string> = {
  draft: "Draft",
  final: "Final submission",
  material: "Supporting material",
};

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
  active: "In progress",
  revision: "On revision",
  review: "In staff review",
  delivered: "Delivered",
  approved: "Approved",
  closed: "Closed",
} as const;
export type WriterOrderTab = keyof typeof writerOrderTabLabels;

export function writerFeeCents(orderPriceCents: number) {
  return Math.round(orderPriceCents / 5);
}

export function writerTurnaroundMs(customerDueAt: Date, now: Date) {
  return Math.max(0, Math.floor((customerDueAt.getTime() - now.getTime()) / 5));
}

export function assignedWriterDeadline(customerDueAt: Date, assignedAt: Date) {
  return new Date(
    assignedAt.getTime() + writerTurnaroundMs(customerDueAt, assignedAt),
  );
}

export function writerOrderTab(
  orderStatus: string,
  released: boolean,
  submitted: boolean,
): WriterOrderTab {
  if (released || orderStatus === "cancelled") return "closed";
  if (orderStatus === "approved") return "approved";
  if (orderStatus === "completed") return "delivered";
  if (orderStatus === "revision") return "revision";
  return submitted ? "review" : "active";
}
