import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({
      href: "/account",
      headers: { "Cache-Control": "private, no-store" },
    });
  },
});
