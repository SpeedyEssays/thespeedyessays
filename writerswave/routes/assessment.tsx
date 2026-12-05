import { createFileRoute, redirect } from "@tanstack/react-router";
import { getWriterAssessment } from "@/lib/writer-assessment.functions";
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
  return <WriterAssessment initial={Route.useLoaderData()} />;
}
