import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
  Mail,
} from "lucide-react";
import {
  login,
  logout,
  readSupabaseAccountLink,
  recoverPassword,
  requestPasswordRecovery,
  resendSignupConfirmation,
  signup,
  type AccountEmailLinkType,
} from "@/lib/supabase-account";
import { writerRegistrationPortal } from "@/lib/writers";
import { getWriterAccess } from "./access.functions";
import { WriterBrand, WriterCopyright } from "./brand";
import {
  showWriterSignInNotice,
  type WriterSignInNotice,
} from "./session-notice";

type Mode = "login" | "signup" | "forgot" | "resend";
type PasswordSetup = { userId: string; invited?: boolean };
type Verification = { type: AccountEmailLinkType } | PasswordSetup;
type Access = Awaited<ReturnType<typeof getWriterAccess>>;

const screen = {
  login: [
    "Welcome back",
    "Sign in to manage your writing assignments.",
    "Sign in",
  ],
  signup: [
    "Create your account",
    "Confirm your email, then complete a timed quiz and writing sample.",
    "Create writer account",
  ],
  forgot: [
    "Reset your password",
    "Enter the email address on your writer account.",
    "Send reset link",
  ],
  resend: [
    "Confirm your email",
    "Enter the email address you used to register.",
    "Resend confirmation",
  ],
} as const;

function explainFailure(error: unknown, mode: Mode) {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : "";
  if (code === "invalid_credentials")
    return "Check your email and password, then try again.";
  if (code === "email_not_confirmed")
    return "Confirm your email before signing in. You can request a new link below.";
  if (code === "weak_password")
    return "Choose a stronger password with at least eight characters.";
  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit"
  )
    return "Too many requests. Wait a few minutes and try again.";
  if (mode === "login") return "We couldn’t sign you in. Please try again.";
  return "We couldn’t complete this request. Please try again in a moment.";
}

function isBanned(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "user_banned"
  );
}

export function WriterAuth({
  mode,
  initial,
  notice,
}: {
  mode: Mode;
  initial: Access;
  notice?: WriterSignInNotice;
}) {
  const [verification, setVerification] = useState<Verification | null>(null);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const message =
      initial.status === "blocked" || initial.status === "expired"
        ? initial.status
        : notice;
    if (message) showWriterSignInNotice(message);
    if (notice) {
      const url = new URL(window.location.href);
      url.searchParams.delete("notice");
      window.history.replaceState(window.history.state, "", url);
    }
  }, [initial.status, notice]);

  useEffect(() => {
    let mounted = true;
    void readSupabaseAccountLink()
      .then(async (link) => {
        if (!mounted) return;
        if (link?.mode === "verify-email") setVerification({ type: link.type });
        else if (link?.mode === "reset") {
          const access = await getWriterAccess();
          if (!mounted) return;
          if (access.status === "blocked") showWriterSignInNotice("blocked");
          else if (access.signedIn) setVerification({ userId: link.userId });
          else {
            await logout().catch(() => {});
            setProblem("A WritersWave account is required.");
          }
        } else if (
          link?.mode === "signed-in" ||
          (!link && initial.signedIn && mode === "login")
        ) {
          const access = await getWriterAccess();
          if (!mounted) return;
          if (access.status === "blocked") showWriterSignInNotice("blocked");
          else if (access.signedIn)
            window.location.replace(
              access.status === "restricted" ? "/verification" : "/writers",
            );
          else await logout().catch(() => {});
        }
      })
      .catch((error) => {
        if (!mounted) return;
        if (isBanned(error)) showWriterSignInNotice("blocked");
        else
          setProblem(
            "This link is invalid or has expired. Request a new link below.",
          );
      });
    return () => {
      mounted = false;
    };
  }, [initial.signedIn, mode]);

  async function confirm() {
    setBusy(true);
    setProblem("");
    try {
      const result = await readSupabaseAccountLink({ confirmEmailLink: true });
      if (result?.mode === "email-change") {
        setVerification(null);
        setMessage(
          result.pending
            ? "Confirmation recorded. Check your other inbox for the second link."
            : "Your email address was updated.",
        );
        return;
      }
      const access = await getWriterAccess();
      if (access.status === "blocked") {
        setVerification(null);
        showWriterSignInNotice("blocked");
      } else if (!access.signedIn) {
        await logout().catch(() => {});
        setVerification(null);
        setProblem("A WritersWave account is required.");
      } else if (result?.mode === "reset") {
        setVerification({ userId: result.userId });
      } else if (result?.mode === "signed-in") {
        window.location.replace(
          access.status === "restricted" ? "/verification" : "/writers",
        );
      } else {
        throw new Error("Invalid link");
      }
    } catch (error) {
      setVerification(null);
      if (isBanned(error)) showWriterSignInNotice("blocked");
      else
        setProblem(
          "This link is invalid or has expired. Request a new link below.",
        );
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    setMessage("");
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    try {
      if (
        verification &&
        ("userId" in verification || verification.type === "invite")
      ) {
        let setup: PasswordSetup;
        if ("userId" in verification) {
          setup = verification;
        } else {
          try {
            const link = await readSupabaseAccountLink({
              confirmEmailLink: true,
            });
            if (link?.mode !== "reset") throw new Error("Invalid invitation");
            setup = { userId: link.userId, invited: true };
            setVerification(setup);
          } catch (error) {
            setVerification(null);
            if (isBanned(error)) showWriterSignInNotice("blocked");
            else
              setProblem(
                "This invitation link is invalid or has expired. Request a new confirmation email below.",
              );
            return;
          }
        }
        const access = await getWriterAccess();
        if (access.status === "blocked") {
          setVerification(null);
          showWriterSignInNotice("blocked");
          return;
        }
        if (!access.signedIn) {
          await logout().catch(() => {});
          setVerification(null);
          setProblem("A WritersWave account is required.");
          return;
        }
        await recoverPassword(password, setup.userId);
        if (setup.invited) {
          window.location.replace("/assessment");
          return;
        }
        await logout();
        setVerification(null);
        setMessage(
          "Your password was changed. Sign in with your new password.",
        );
      } else if (mode === "login") {
        await login(email, password);
        const access = await getWriterAccess().catch(() => null);
        if (access?.status === "blocked") {
          showWriterSignInNotice("blocked");
          return;
        }
        if (!access?.signedIn) {
          await logout().catch(() => {});
          setProblem(
            access
              ? "Sign in with your WritersWave writer account."
              : "We couldn’t verify your writer account. Please try again.",
          );
          return;
        }
        window.location.replace(
          access.status === "restricted" ? "/verification" : "/writers",
        );
      } else if (mode === "signup") {
        const fullName = String(data.get("name") ?? "").trim();
        if (!fullName) {
          setProblem("Enter your full name.");
          return;
        }
        await signup(email, password, {
          full_name: fullName,
          registration_portal: writerRegistrationPortal,
        });
        setMessage(
          "Check your inbox or spam folder for the confirmation link. Confirm your email to start the WritersWave assessment.",
        );
      } else if (mode === "forgot") {
        await requestPasswordRecovery(email);
        setMessage(
          "If a writer account matches this email, you’ll receive a password reset link.",
        );
      } else {
        await resendSignupConfirmation(email);
        setMessage(
          "If this address is awaiting confirmation, you’ll receive a new email.",
        );
      }
    } catch (error) {
      if (isBanned(error)) showWriterSignInNotice("blocked");
      else setProblem(explainFailure(error, mode));
    } finally {
      setBusy(false);
    }
  }

  const invited =
    verification &&
    ("type" in verification
      ? verification.type === "invite"
      : verification.invited);
  const reset = invited || (verification && "userId" in verification);
  const verify =
    verification && "type" in verification && verification.type !== "invite";
  const recovery = verify && verification.type === "recovery";
  const [title, description, action] = invited
    ? [
        "Accept your WritersWave invitation",
        "Set a password to continue to document verification.",
        "Set password and continue",
      ]
    : reset
      ? [
          "Choose a new password",
          "Use eight or more characters for your new password.",
          "Save password",
        ]
      : verify
        ? [
            recovery ? "Reset your password" : "Confirm your email",
            recovery
              ? "Continue to choose a new password."
              : "Verify your email to finish setting up your writer account.",
            recovery ? "Continue" : "Confirm email address",
          ]
        : screen[mode];
  const hasPassword = reset || mode === "login" || mode === "signup";

  return (
    <main className="ww-auth">
      <section className="ww-auth-scene">
        <WriterBrand />
        <div className="ww-scene-copy">
          <p className="ww-scene-title">
            Your writing
            <br />
            workspace.
          </p>
          <p>
            Find your next assignment, submit work for review, and track your
            earnings.
          </p>
        </div>
      </section>
      <section className="ww-auth-content" aria-labelledby="writer-auth-title">
        <div className="ww-mobile-brand">
          <WriterBrand />
        </div>
        <div className="ww-auth-card">
          {mode !== "login" && !verification && (
            <a className="ww-return" href="/account">
              <ArrowLeft size={16} /> Back to sign in
            </a>
          )}
          {verify && (
            <span className="ww-auth-icon">
              <Mail size={23} aria-hidden="true" />
            </span>
          )}
          <h1 id="writer-auth-title">{title}</h1>
          <p className="ww-auth-description">{description}</p>
          {problem && (
            <div className="ww-alert ww-alert-error" role="alert">
              <AlertCircle size={18} /> <span>{problem}</span>
            </div>
          )}
          {message && (
            <div className="ww-alert ww-alert-success" role="status">
              <CheckCircle2 size={18} /> <span>{message}</span>
            </div>
          )}
          {verify ? (
            <button
              className="ww-primary"
              type="button"
              onClick={() => void confirm()}
              disabled={busy}
            >
              {busy && <LoaderCircle className="animate-spin" size={17} />}{" "}
              {action}
            </button>
          ) : (
            <form
              key={reset ? "reset" : mode}
              method="post"
              onSubmit={(event) => void submit(event)}
              className="ww-auth-form"
            >
              {!reset && mode === "signup" && (
                <label className="ww-field">
                  Full name
                  <input
                    name="name"
                    autoComplete="name"
                    maxLength={100}
                    placeholder="Your full name"
                    required
                  />
                </label>
              )}
              {!reset && (
                <label className="ww-field">
                  Email address
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    placeholder="you@example.com"
                    required
                  />
                </label>
              )}
              {hasPassword && (
                <div className="ww-field">
                  <div className="ww-password-label">
                    <label htmlFor="writer-password">
                      {reset ? "New password" : "Password"}
                    </label>
                    {mode === "login" && !reset && (
                      <a href="/account?mode=forgot">Forgot password?</a>
                    )}
                  </div>
                  <div className="ww-password">
                    <input
                      id="writer-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        mode === "login" && !reset
                          ? "current-password"
                          : "new-password"
                      }
                      minLength={mode === "login" && !reset ? undefined : 8}
                      maxLength={128}
                      placeholder={
                        mode === "login" && !reset
                          ? "Your password"
                          : "At least 8 characters"
                      }
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
              )}
              <button className="ww-primary" type="submit" disabled={busy}>
                {busy && <LoaderCircle className="animate-spin" size={17} />}{" "}
                {busy ? "Please wait…" : action}
              </button>
            </form>
          )}
          {!verification && (
            <div className="ww-auth-links">
              {mode === "login" ? (
                <p>
                  New to WritersWave?{" "}
                  <a href="/account?signup=true">Create an account</a>
                </p>
              ) : (
                <p>
                  Already have an account? <a href="/account">Sign in</a>
                </p>
              )}
              {mode !== "resend" && (
                <a href="/account?mode=resend">Resend confirmation email</a>
              )}
              {problem && mode === "login" && (
                <a href="/account?mode=forgot">Request a password reset</a>
              )}
            </div>
          )}
        </div>
      </section>
      <WriterCopyright />
    </main>
  );
}
