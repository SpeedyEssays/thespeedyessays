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
    "Referrer-Policy": "no-referrer",
  }),
  loader: async () => {
    if (!(await getWriterAccess()).signedIn)
      throw redirect({
        href: "/account",
        headers: { "Cache-Control": "private, no-store" },
      });
    return getWriterWorkspace();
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
