import { createFileRoute } from "@tanstack/react-router";
import { serveOrderFile } from "@/lib/order-file-response.server";

export const Route = createFileRoute("/api/files/$id")({
  server: {
    handlers: {
      GET: ({ request, params }) => serveOrderFile(request, params.id),
    },
  },
});
