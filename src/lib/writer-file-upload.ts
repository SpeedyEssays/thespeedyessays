import { createBrowserClient } from "@supabase/ssr";
import { supabaseConfig } from "./supabase-config";

export async function uploadWriterFile(
  target: { bucket: string; path: string },
  file: File,
  contentType = "application/octet-stream",
) {
  const { url, key } = supabaseConfig();
  const { error } = await createBrowserClient(url, key)
    .storage.from(target.bucket)
    .upload(target.path, file, { contentType, upsert: false });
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
