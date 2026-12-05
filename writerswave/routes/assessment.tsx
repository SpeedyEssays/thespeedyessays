import { createFileRoute, redirect } from "@tanstack/react-router";
import { getWriterAssessment } from "@/lib/writer-assessment.functions";
import { recordWriterActivity } from "@/lib/writer-presence.functions";
import { useVisibleActivity } from "@/lib/use-customer-activity";
import { getWriterAccess } from "../access.functions";
import { WriterAssessment } from "../assessment";

export const Route = createFileRoute("/assessment")({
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
    if (access.status === "restricted")
      throw redirect({ href: "/verification" });
    if (access.status === "active") throw redirect({ href: "/writers" });
    return getWriterAssessment();
  },
  component: AssessmentScreen,
});

function AssessmentScreen() {
  useVisibleActivity(recordWriterActivity, true);
  return <WriterAssessment initial={Route.useLoaderData()} />;
}
