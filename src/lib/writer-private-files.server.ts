import { and, eq, isNull, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  writerApplicationDocuments,
  writerAssessments,
  writerAssignments,
  writerMessages,
  writerSupportFiles,
  writerSupportTickets,
  writerTicketMessages,
  orders,
} from "../../db/schema";
import type { ChatAttachment } from "./chat-message";
import { readSessionUser, supabaseServerClient } from "./session.server";
import {
  privateWriterMimeType,
  writerChatFormats,
  writerPrivateBucket,
  writerPrivateObjectPath,
  type WriterPrivatePurpose,
  type WriterPrivateUpload,
} from "./writer-private-files";
import type { WriterDb } from "./writers.server";
import { writerOrderFilesVisible } from "./writers";

export async function verifyWriterPrivateUploads(
  db: Pick<WriterDb, "execute">,
  ownerId: string,
  purpose: WriterPrivatePurpose,
  files: readonly (WriterPrivateUpload & { mimeType: string | null })[],
  folderId = ownerId,
) {
  const paths = files.map((file) =>
    writerPrivateObjectPath(folderId, purpose, file.id),
  );
  const { rows } = await db.execute<{
    path: string;
    size: string;
    mime: string | null;
  }>(sql`
    select name as path, metadata ->> 'size' as size, metadata ->> 'mimetype' as mime
    from storage.objects
    where bucket_id = ${writerPrivateBucket} and owner_id = ${ownerId}
      and name in (${sql.join(
        paths.map((path) => sql`${path}`),
        sql`, `,
      )})
  `);
  const stored = new Map(rows.map((row) => [row.path, row]));
  if (
    files.some((file, index) => {
      const row = stored.get(paths[index]);
      return (
        !file.mimeType ||
        !row ||
        Number(row.size) !== file.size ||
        row.mime?.split(";", 1)[0] !== file.mimeType
      );
    })
  )
    throw new Error(
      "One or more files could not be verified. Select the files again and retry.",
    );
}

export async function writerChatAttachmentValues(
  db: Pick<WriterDb, "execute">,
  writerId: string,
  attachment: WriterPrivateUpload | undefined,
) {
  if (!attachment) return {};
  await verifyWriterPrivateUploads(db, writerId, "chat", [
    {
      ...attachment,
      mimeType: privateWriterMimeType(attachment.name, writerChatFormats),
    },
  ]);
  return {
    attachmentId: attachment.id,
    attachmentName: attachment.name,
    attachmentSize: attachment.size,
  };
}

export function writerChatAttachmentView(
  scope: "order" | "ticket",
  row: {
    attachmentId: string | null;
    attachmentName: string | null;
    attachmentSize: number | null;
  },
): ChatAttachment | null {
  return row.attachmentId && row.attachmentName && row.attachmentSize
    ? {
        name: row.attachmentName,
        size: row.attachmentSize,
        href: "/api/writer-private-files/" + scope + "-" + row.attachmentId,
      }
    : null;
}

const missing = () =>
  new Response("File not found.", {
    status: 404,
    headers: { "Cache-Control": "private, no-store" },
  });

export async function serveWriterPrivateFile(key: string) {
  const match = /^(application|order|ticket|support)-(.+)$/.exec(key);
  if (!match) return missing();
  const [, scope, id] = match;
  if (!z.uuid().safeParse(id).success) return missing();
  const user = await readSessionUser();
  if (!user || user.isAdmin === Boolean(user.isWriter)) return missing();

  // Application documents are staff-only, even after writer approval.
  if (scope === "application" && !user.isAdmin) return missing();

  const db = getDb();
  if (scope === "support") {
    const [report] = await db
      .select({
        assignmentId: writerSupportFiles.assignmentId,
        name: writerSupportFiles.name,
        writerId: writerAssignments.writerId,
        releasedAt: writerAssignments.releasedAt,
        status: orders.status,
      })
      .from(writerSupportFiles)
      .innerJoin(
        writerAssignments,
        eq(writerAssignments.id, writerSupportFiles.assignmentId),
      )
      .innerJoin(orders, eq(orders.id, writerAssignments.orderId))
      .where(eq(writerSupportFiles.id, id));
    if (
      !report ||
      (!user.isAdmin &&
        (user.id !== report.writerId ||
          user.writerStatus !== "active" ||
          report.releasedAt ||
          !writerOrderFilesVisible(report.status)))
    )
      return missing();
    return downloadWriterPrivateFile(
      report.assignmentId,
      "support",
      id,
      report.name,
    );
  }

  const [file] =
    scope === "application"
      ? await db
          .select({
            writerId: writerApplicationDocuments.writerId,
            name: writerApplicationDocuments.name,
          })
          .from(writerApplicationDocuments)
          .innerJoin(
            writerAssessments,
            eq(writerAssessments.writerId, writerApplicationDocuments.writerId),
          )
          .where(
            and(
              eq(writerApplicationDocuments.id, id),
              sql`${writerAssessments.documentsSubmittedAt} is not null`,
            ),
          )
      : scope === "order"
        ? await db
            .select({
              writerId: writerAssignments.writerId,
              name: writerMessages.attachmentName,
            })
            .from(writerMessages)
            .innerJoin(
              writerAssignments,
              eq(writerAssignments.id, writerMessages.assignmentId),
            )
            .innerJoin(orders, eq(orders.id, writerAssignments.orderId))
            .where(
              and(
                eq(writerMessages.attachmentId, id),
                eq(writerMessages.channel, "team"),
                eq(writerMessages.sender, "writer"),
                isNull(writerMessages.removedAt),
                user.isAdmin
                  ? undefined
                  : and(
                      isNull(writerAssignments.releasedAt),
                      notInArray(orders.status, ["approved", "cancelled"]),
                    ),
              ),
            )
        : await db
            .select({
              writerId: writerSupportTickets.writerId,
              name: writerTicketMessages.attachmentName,
            })
            .from(writerTicketMessages)
            .innerJoin(
              writerSupportTickets,
              eq(writerSupportTickets.id, writerTicketMessages.ticketId),
            )
            .where(
              and(
                eq(writerTicketMessages.attachmentId, id),
                eq(writerTicketMessages.sender, "writer"),
                isNull(writerTicketMessages.removedAt),
              ),
            );
  if (
    !file?.name ||
    (!user.isAdmin &&
      (user.id !== file.writerId ||
        (scope !== "ticket" && user.writerStatus !== "active")))
  )
    return missing();

  return downloadWriterPrivateFile(
    file.writerId,
    scope === "application" ? "application" : "chat",
    id,
    file.name,
  );
}

async function downloadWriterPrivateFile(
  folderId: string,
  purpose: WriterPrivatePurpose,
  id: string,
  name: string,
) {
  const path = writerPrivateObjectPath(folderId, purpose, id);
  const { data: stream } = await supabaseServerClient()
    .storage.from(writerPrivateBucket)
    .download(path)
    .asStream();
  if (!stream) return missing();
  const filename = encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => "%" + char.charCodeAt(0).toString(16),
  );
  return new Response(stream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename*=UTF-8''" + filename,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
