import { createFileRoute } from "@tanstack/react-router";
import { serveWriterPrivateFile } from "@/lib/writer-private-files.server";

export const Route = createFileRoute("/api/writer-private-files/$id")({
  server: {
    handlers: { GET: ({ params }) => serveWriterPrivateFile(params.id) },
  },
});
