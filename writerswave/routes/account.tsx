import { createFileRoute } from "@tanstack/react-router";
import { getWriterAccess } from "../access.functions";
import { WriterAuth } from "../auth";
import { writerSignInNotice } from "../session-notice";

export const Route = createFileRoute("/account")({
  validateSearch: (search: Record<string, unknown>) => ({
    notice: writerSignInNotice(search.notice),
    signup: search.signup === true ? true : undefined,
    mode:
      search.mode === "forgot" || search.mode === "resend"
        ? (search.mode as "forgot" | "resend")
        : undefined,
  }),
  loader: () => getWriterAccess(),
  headers: () => ({
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
  }),
  component: AuthScreen,
});

function AuthScreen() {
  const search = Route.useSearch();
  const mode = search.signup ? "signup" : (search.mode ?? "login");
  return (
    <WriterAuth
      key={mode}
      mode={mode}
      initial={Route.useLoaderData()}
      notice={search.notice}
    />
  );
}
