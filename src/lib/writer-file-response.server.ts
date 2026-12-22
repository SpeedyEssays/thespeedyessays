import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import { writerFiles } from "../../db/schema";
import { streamOrderFile } from "@/lib/files.server";
import { readSessionUser, supabaseServerClient } from "@/lib/session.server";
import { requireWriterAssignment } from "@/lib/writers.server";
import { writerOrderFilesVisible } from "@/lib/writers";

function missingFile() {
  return new Response("File not found.", {
    status: 404,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function serveWriterFile(id: string) {
  if (!z.uuid().safeParse(id).success) return missingFile();
  const user = await readSessionUser();
  if (!user || (!user.isAdmin && !user.isWriter)) return missingFile();
  const db = getDb();
  const [file] = await db
    .select()
    .from(writerFiles)
    .where(eq(writerFiles.id, id));
  if (!file) return missingFile();

  if (user.isWriter) {
    try {
      const { order } = await requireWriterAssignment(
        db,
        user.id,
        file.assignmentId,
      );
      if (!writerOrderFilesVisible(order.status)) return missingFile();
    } catch {
      return missingFile();
    }
  }

  const stream = await streamOrderFile(
    file.blobKey,
    user.isWriter ? supabaseServerClient().storage : undefined,
  );
  if (!stream) return missingFile();
  const name = encodeURIComponent(file.name).replace(
    /['()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16),
  );
  return new Response(stream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename*=UTF-8''" + name,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
