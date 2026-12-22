export const writerGmailAddress = "admin.writerswave@gmail.com";

export type WriterApplicationDecision = "approved" | "declined";
export type WriterEmailDecision = WriterApplicationDecision | "blocked";

export const writerBlockReasons = [
  "quality",
  "deadlines",
  "conduct",
  "other",
] as const;
export type WriterBlockReason = (typeof writerBlockReasons)[number];
export const writerBlockReasonLabels: Record<WriterBlockReason, string> = {
  quality: "Quality of work",
  deadlines: "Repeated missed deadlines",
  conduct: "Breach of WritersWave policies",
  other: "Other",
};
export const writerBlockReasonText = {
  quality: "Your work did not meet our editorial quality standards.",
  deadlines: "You repeatedly missed agreed assignment deadlines.",
  conduct: "Your account activity breached WritersWave’s policies.",
};

export const decisionEmailRetryWindowMs = 22 * 60 * 60 * 1000;

export function writerDecisionEmailIssue(code: string) {
  switch (code) {
    case "not-configured":
    case "missing-settings":
      return "The Staff Worker cannot see WRITERSWAVE_EMAIL_URL or WRITERSWAVE_EMAIL_SECRET. The site owner can save both values under Connect Gmail.";
    case "missing-url":
      return "The Staff Worker is missing WRITERSWAVE_EMAIL_URL. Use the WritersWave Apps Script deployment URL.";
    case "missing-secret":
      return "The Staff Worker is missing WRITERSWAVE_EMAIL_SECRET. Use the signing secret from Script properties.";
    case "invalid-url":
      return "Use the deployed Google Apps Script URL ending in /exec.";
    case "invalid-secret":
      return "Use the 64-character WRITERSWAVE_EMAIL_SECRET value from Script properties.";
    case "shared-deployment":
      return "This deployment is already used by SpeedyEssays. Use the Apps Script deployment for the WritersWave Gmail account.";
    case "settings-unavailable":
      return "The portal could not access the saved Gmail settings. Try again shortly.";
    case "deployment-access":
      return "Google requires sign-in for this sender. Check the Apps Script web app access and owner authorization.";
    case "access-denied":
      return "The Gmail sender rejected its signing secret. Copy the matching signing secret from the WritersWave Apps Script properties.";
    case "deployment-missing":
      return "Google could not find this web app. Check the deployed Apps Script URL.";
    case "quota":
      return "The Gmail sender has reached its daily limit. The email remains queued.";
    case "invalid":
      return "The Gmail sender rejected the message. Check the applicant’s email and the sender version.";
    default:
      return "The Gmail sender could not confirm delivery yet. The email will be retried.";
  }
}
