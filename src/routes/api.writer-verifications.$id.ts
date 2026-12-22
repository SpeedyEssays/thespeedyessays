import { createFileRoute } from "@tanstack/react-router";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  writerVerificationEvidence,
  writerVerifications,
} from "../../db/schema";
import { readSessionUser, supabaseServerClient } from "@/lib/session.server";
import { writerVerificationBucket } from "@/lib/writer-verification";

export const Route = createFileRoute("/api/writer-verifications/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const headers = { "Cache-Control": "private, no-store" };
        const missing = () =>
          new Response("Document not found.", { status: 404, headers });
        if (!z.uuid().safeParse(params.id).success) return missing();
        const user = await readSessionUser();
        if (!user?.isAdmin || user.isWriter) return missing();

        const [file] = await getDb()
          .select({
            bytes: writerVerificationEvidence.document,
            name: writerVerificationEvidence.documentName,
            path: writerVerificationEvidence.documentPath,
          })
          .from(writerVerificationEvidence)
          .innerJoin(
            writerVerifications,
            eq(
              writerVerifications.id,
              writerVerificationEvidence.verificationId,
            ),
          )
          .where(
            and(
              eq(writerVerificationEvidence.verificationId, params.id),
              inArray(writerVerifications.status, [
                "submitted",
                "cleared",
                "blocked",
              ]),
            ),
          );
        if (!file?.name) return missing();
        const body = file.path
          ? (
              await supabaseServerClient()
                .storage.from(writerVerificationBucket)
                .download(file.path, {}, { cache: "no-store" })
                .asStream()
            ).data
          : file.bytes
            ? Uint8Array.from(file.bytes)
            : null;
        if (!body) return missing();
        const filename = encodeURIComponent(file.name).replace(
          /['()*]/g,
          (char) => "%" + char.charCodeAt(0).toString(16),
        );
        return new Response(body, {
          headers: {
            ...headers,
            "Content-Type": "application/octet-stream",
            "Content-Disposition": "attachment; filename*=UTF-8''" + filename,
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
