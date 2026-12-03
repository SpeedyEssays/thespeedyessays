import { createFileRoute, redirect } from "@tanstack/react-router";
import {
  WritersWorkspace,
  writerWorkspaceSearch,
} from "@/components/writers-workspace";
import { getWriterWorkspace } from "@/lib/writers.functions";
import { getWriterAccess } from "../access.functions";

export const Route = createFileRoute("/writers")({
  validateSearch: (search) => writerWorkspaceSearch.parse(search),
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
      throw redirect({
        href: "/account" + notice,
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    if (access.status === "restricted")
      throw redirect({ href: "/verification" });
    if (access.status === "pending") {
      throw redirect({
        href: "/assessment",
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    const workspace = await getWriterWorkspace();
    if (workspace.account.status === "restricted")
      throw redirect({ href: "/verification" });
    if (workspace.account.status === "blocked") {
      throw redirect({
        href: "/account?notice=blocked",
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    return workspace;
  },
  component: WorkspaceScreen,
});

function WorkspaceScreen() {
  return (
    <WritersWorkspace
      signedIn
      initial={Route.useLoaderData()}
      search={Route.useSearch()}
    />
  );
}
