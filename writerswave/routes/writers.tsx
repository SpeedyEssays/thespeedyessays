import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  WritersWorkspace,
  writerWorkspaceSearch,
} from "@/components/writers-workspace";
import { getWriterAccess } from "../access.functions";
import { WriterBrand } from "../brand";

export const Route = createFileRoute("/writers")({
  ssr: false,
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
  },
  pendingComponent: WorkspaceLoading,
  errorComponent: WorkspaceLoadError,
  component: WorkspaceScreen,
});

function WorkspaceScreen() {
  return (
    <WritersWorkspace signedIn initial={null} search={Route.useSearch()} />
  );
}

function WorkspaceLoading() {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-6 py-16">
      <WriterBrand />
      <p role="status" data-writer-workspace-shell="">
        Opening your workspace…
      </p>
      <noscript>Enable JavaScript to open your WritersWave dashboard.</noscript>
    </main>
  );
}

function WorkspaceLoadError() {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-lg space-y-4 px-6 py-16">
      <WriterBrand />
      <h1 className="font-sans text-2xl font-bold">
        Your workspace couldn’t load
      </h1>
      <Button type="button" onClick={() => void router.invalidate()}>
        Try again
      </Button>
    </main>
  );
}
