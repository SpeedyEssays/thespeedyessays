import { toast } from "sonner";
import {
  accountBlocked,
  sessionExpired,
  writerAccountBlocked,
  writerVerificationRequired,
} from "./portal-access";
import { writersWaveDeployment } from "./supabase-config";

const flashKey = writersWaveDeployment
  ? "writerswave.portal-success"
  : "speedyessays.portal-success";
let redirecting = false;

export function showPortalSuccessOnNextPage(message: string) {
  try {
    sessionStorage.setItem(flashKey, message);
  } catch {
    /* Storage can be disabled. */
  }
}

export function showPendingPortalSuccess() {
  try {
    const message = sessionStorage.getItem(flashKey);
    if (!message) return;
    sessionStorage.removeItem(flashKey);
    toast.success(message);
  } catch {
    /* Storage can be disabled. */
  }
}

export function handlePortalSessionError(error: unknown) {
  if (typeof window === "undefined" || !(error instanceof Error)) return false;
  const problem =
    error.message === accountBlocked
      ? "blocked"
      : error.message === sessionExpired
        ? "expired"
        : null;
  if (
    writersWaveDeployment &&
    /^\/(writers|assessment|verification)$/.test(window.location.pathname)
  ) {
    if (
      error.message === writerVerificationRequired &&
      window.location.pathname !== "/verification"
    ) {
      if (!redirecting) {
        redirecting = true;
        window.location.replace("/verification");
      }
      return true;
    }
    const notice = error.message === writerAccountBlocked ? "blocked" : problem;
    if (!notice) return false;
    if (!redirecting) {
      redirecting = true;
      window.location.replace("/account?notice=" + notice);
    }
    return true;
  }
  if (!problem || !/^\/(dashboard|admin|order)$/.test(window.location.pathname))
    return false;
  if (!redirecting) {
    redirecting = true;
    const query = new URLSearchParams({
      next: window.location.pathname + window.location.search,
      session: problem,
    });
    window.location.replace(`/account?${query}`);
  }
  return true;
}
