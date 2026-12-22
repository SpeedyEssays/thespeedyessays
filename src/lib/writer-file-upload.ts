import { createBrowserClient } from "@supabase/ssr";
import { supabaseConfig } from "./supabase-config";
import type { ChatAttachmentDraft } from "./chat-message";
import {
  checkWriterPrivateFile,
  privateWriterMimeType,
  writerChatFormats,
  writerPrivateBucket,
  writerPrivateObjectPath,
  type WriterFileExtension,
  type WriterPrivatePurpose,
} from "./writer-private-files";

export async function uploadWriterFile(
  target: { bucket: string; path: string; cacheControl?: string },
  file: Blob,
  contentType = "application/octet-stream",
) {
  const { url, key } = supabaseConfig();
  const { error } = await createBrowserClient(url, key)
    .storage.from(target.bucket)
    .upload(target.path, file, {
      contentType,
      upsert: false,
      cacheControl: target.cacheControl ?? "3600",
    });
  if (
    !error ||
    error.statusCode === "409" ||
    /already exists|duplicate/i.test(error.message)
  )
    return;
  if (
    error.statusCode === "413" ||
    /exceed|too large|maximum.*size/i.test(error.message)
  )
    throw new Error("This file exceeds the storage service’s upload limit.");
  throw new Error(
    "The file could not be uploaded. Check your access and try again.",
  );
}

export async function uploadPrivateWriterFile(
  folderId: string,
  purpose: WriterPrivatePurpose,
  draft: ChatAttachmentDraft,
  formats: readonly WriterFileExtension[],
) {
  const { id, file } = draft;
  const name = file.name.trim();
  const mimeType = privateWriterMimeType(name, formats);
  if (!mimeType || !checkWriterPrivateFile(file, formats))
    throw new Error("Choose a supported file up to 20 MB.");
  await uploadWriterFile(
    {
      bucket: writerPrivateBucket,
      path: writerPrivateObjectPath(folderId, purpose, id),
      cacheControl: "0",
    },
    file.slice(0, file.size, mimeType),
    mimeType,
  );
  return { id, name, size: file.size };
}

export async function uploadWriterChatAttachment(draft?: ChatAttachmentDraft) {
  if (!draft) return undefined;
  const { url, key } = supabaseConfig();
  const { data } = await createBrowserClient(url, key).auth.getSession();
  if (!data.session) throw new Error("Sign in again to attach files.");
  return uploadPrivateWriterFile(
    data.session.user.id,
    "chat",
    draft,
    writerChatFormats,
  );
}
