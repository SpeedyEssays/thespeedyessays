export const staffAccountOnly =
  "This email is registered for the Staff Portal only.";
export const customerAccountOnly =
  "This email is registered for the Customer Portal only.";
export const writerAccountOnly =
  "This email belongs to a WritersWave account. Sign in to the writer portal.";

export const accountBlocked =
  "Account blocked. Please contact the site administrator.";
export const writerAccountBlocked =
  "Your account is blocked. Contact WritersWave Support.";
export const writerVerificationRequired =
  "Verification for your account is required.";
export const sessionExpired = "Your session has expired. Please sign in again.";
export type PortalSessionProblem = "blocked" | "expired";

export function sessionProblemText(problem: PortalSessionProblem) {
  return problem === "blocked" ? accountBlocked : sessionExpired;
}
