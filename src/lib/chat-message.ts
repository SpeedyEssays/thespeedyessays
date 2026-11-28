import { z } from "zod";
import { checkOrderFile } from "./orders";

export const messageBody = z.string().trim().min(1);

export type ChatAttachment = { name: string; size: number; href: string };
export type ChatAttachmentDraft = { file: File; id: string };

export const chatMessageInput = z
  .object({
    body: z.string().trim().default(""),
    file: z
      .file()
      .refine(checkOrderFile, "Choose a supported file up to 4 MB.")
      .optional(),
    attachmentId: z.uuid().optional(),
  })
  .refine(
    ({ body, file, attachmentId }) =>
      Boolean(file) === Boolean(attachmentId) && Boolean(body || file),
    "Write a message or attach a file.",
  );

export function readChatFields(data: unknown) {
  return data instanceof FormData ? Object.fromEntries(data) : data;
}

export function chatPayload(
  fields: Record<string, string>,
  attachment?: ChatAttachmentDraft,
) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  if (attachment) {
    data.set("file", attachment.file);
    data.set("attachmentId", attachment.id);
  }
  return data;
}

export function chatAttachmentView(
  scope: "order" | "website",
  row: {
    id: number;
    attachmentName: string | null;
    attachmentSize: number | null;
  },
): ChatAttachment | null {
  return row.attachmentName && row.attachmentSize !== null
    ? {
        name: row.attachmentName,
        size: row.attachmentSize,
        href: `/api/chat-files/${scope}-${row.id}`,
      }
    : null;
}
