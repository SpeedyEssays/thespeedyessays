import { createFileRoute } from "@tanstack/react-router";
import { serveWriterFile } from "@/lib/writer-file-response.server";

export const Route = createFileRoute("/api/writer-files/$id")({
  server: {
    handlers: {
      GET: ({ params }) => serveWriterFile(params.id),
    },
  },
});
