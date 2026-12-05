import { createFileRoute, redirect } from "@tanstack/react-router";
import { getWriterVerification } from "@/lib/writer-verification.functions";
import { recordWriterActivity } from "@/lib/writer-presence.functions";
import { useVisibleActivity } from "@/lib/use-customer-activity";
import { getWriterAccess } from "../access.functions";
import { WriterVerification } from "../verification";

export const Route = createFileRoute("/verification")({
  headers: () => ({
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "same-origin",
  }),
  loader: async () => {
    const access = await getWriterAccess();
    if (!access.signedIn) {
      const notice =
        access.status === "blocked" || access.status === "expired"
          ? "?notice=" + access.status
          : "";
      throw redirect({ href: "/account" + notice });
    }
    if (access.status !== "restricted") throw redirect({ href: "/writers" });
    return getWriterVerification();
  },
  component: VerificationScreen,
});

function VerificationScreen() {
  useVisibleActivity(recordWriterActivity, true);
  return <WriterVerification initial={Route.useLoaderData()} />;
}
