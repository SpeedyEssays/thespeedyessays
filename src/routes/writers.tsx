import { createFileRoute } from "@tanstack/react-router";
import {
  WritersWorkspace,
  writerWorkspaceSearch,
} from "@/components/writers-workspace";
import { getPortalSession } from "@/lib/identity.functions";
import { getWriterWorkspace } from "@/lib/writers.functions";

export const Route = createFileRoute("/writers")({
  validateSearch: (search) => writerWorkspaceSearch.parse(search),
  beforeLoad: async () => ({ session: await getPortalSession() }),
  loader: async ({ context }) =>
    context.session.user?.isWriter ? getWriterWorkspace() : null,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [
      { title: "WritersWave | Writer workspace" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WritersPage,
});

function WritersPage() {
  const { session } = Route.useRouteContext();
  return (
    <WritersWorkspace
      initial={Route.useLoaderData()}
      signedIn={Boolean(session.user)}
      blocked={session.problem === "blocked"}
      search={Route.useSearch()}
    />
  );
}
