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
export const maxWriterVerificationFileMb = 20;
export const maxWriterVerificationFileBytes =
  maxWriterVerificationFileMb * 1024 * 1024;
export const writerVerificationFileAccept = ".pdf,.jpg,.jpeg,.png";
export const writerVerificationBucket = "writerswave-verification";

export function writerVerificationFileType(name: string, bytes: Uint8Array) {
  const extension = name.toLowerCase().split(".").at(-1);
  const startsWith = (signature: number[]) =>
    signature.every((byte, index) => bytes[index] === byte);
  if (extension === "pdf" && startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]))
    return "application/pdf";
  if (
    (extension === "jpeg" || extension === "jpg") &&
    bytes.length >= 5 &&
    startsWith([0xff, 0xd8, 0xff])
  )
    return "image/jpeg";
  if (
    extension === "png" &&
    startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  )
    return "image/png";
  return null;
}
