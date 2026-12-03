export const writerVerificationReasons = [
  "identity",
  "profile",
  "payout",
  "security",
  "duplicate",
  "account-ownership",
  "quality",
  "policy",
  "other",
] as const;
export type WriterVerificationReason =
  (typeof writerVerificationReasons)[number];
export const writerVerificationReasonLabels: Record<
  WriterVerificationReason,
  string
> = {
  identity: "Identity confirmation",
  profile: "Profile details mismatch",
  payout: "Payout account ownership",
  security: "Unusual sign-in activity",
  duplicate: "Possible duplicate account",
  "account-ownership": "Account ownership confirmation",
  quality: "Work quality or originality review",
  policy: "Policy or conduct review",
  other: "Other account review",
};

export const writerVerificationEvidenceKinds = [
  "government-id",
  "document",
  "written",
] as const;
export type WriterVerificationEvidenceKind =
  (typeof writerVerificationEvidenceKinds)[number];
export const writerVerificationEvidenceLabels: Record<
  WriterVerificationEvidenceKind,
  string
> = {
  "government-id": "Government-issued ID",
  document: "Supporting document",
  written: "Written response",
};

export type WriterVerificationStatus =
  "requested" | "submitted" | "cleared" | "blocked" | "expired";

export const writerVerificationHours = [12, 24, 48, 72, 168] as const;
export const maxWriterVerificationFileBytes = 5 * 1024 * 1024;
export const writerVerificationFileAccept = ".pdf,.jpg,.jpeg,.png";
