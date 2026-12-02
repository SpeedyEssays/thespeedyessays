export const notificationKinds = ["notice", "offer"] as const;
export type NotificationKind =
  | (typeof notificationKinds)[number]
  | "payment-reminder"
  | "price-offer"
  | "wallet-credit";

export const notificationLabels: Record<NotificationKind, string> = {
  notice: "Update",
  offer: "Offer",
  "payment-reminder": "Payment reminder",
  "price-offer": "Special price",
  "wallet-credit": "Wallet credit",
};

export const notificationFilters = [
  "all",
  "updates",
  "offers",
  "payments",
  "wallet",
] as const;
export type NotificationFilter = (typeof notificationFilters)[number];

export const notificationFilterLabels: Record<NotificationFilter, string> = {
  all: "All categories",
  updates: "Updates",
  offers: "Offers",
  payments: "Payments",
  wallet: "Wallet",
};

export const notificationFilterKinds: Record<
  Exclude<NotificationFilter, "all">,
  NotificationKind[]
> = {
  updates: ["notice"],
  offers: ["offer", "price-offer"],
  payments: ["payment-reminder"],
  wallet: ["wallet-credit"],
};
