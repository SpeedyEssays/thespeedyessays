export type WriterApplicationDecision = "approved" | "declined";

export const decisionEmailRetryWindowMs = 22 * 60 * 60 * 1000;

export function writerDecisionEmailIssue(code: string) {
  switch (code) {
    case "not-configured":
      return "Connect the WritersWave Gmail sender in the Staff Portal’s Cloudflare settings.";
    case "deployment-access":
      return "Google requires sign-in for this sender. Check the Apps Script web app access and owner authorization.";
    case "access-denied":
      return "The Gmail sender rejected its signing secret. Check that the Apps Script and Cloudflare values match.";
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
