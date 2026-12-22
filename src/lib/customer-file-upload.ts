import { createBrowserClient } from "@supabase/ssr";
import {
  beginCustomerOrderFileUpload,
  finishCustomerOrderFileUpload,
  uploadOrderFile,
} from "./files.functions";
import { supabaseConfig, useSupabase } from "./supabase-config";

export async function uploadCustomerOrderFile(
  code: string,
  uploadId: string,
  file: File,
) {
  if (!useSupabase) {
    const data = new FormData();
    data.set("code", code);
    data.set("kind", "brief");
    data.set("uploadId", uploadId);
    data.set("file", file);
    return uploadOrderFile({ data });
  }

  const upload = await beginCustomerOrderFileUpload({
    data: { code, uploadId },
  });
  if (upload) await uploadPrivateOrderFile(upload, file);
  return finishCustomerOrderFileUpload({
    data: { code, uploadId, name: file.name, size: file.size },
  });
}

export async function uploadPrivateOrderFile(
  upload: { bucket: string; path: string; token: string },
  file: File,
) {
  const { url, key } = supabaseConfig();
  const storage = createBrowserClient(url, key, {
    auth: { detectSessionInUrl: false },
  }).storage;
  const { error } = await storage
    .from(upload.bucket)
    .uploadToSignedUrl(upload.path, upload.token, file, {
      contentType: "application/octet-stream",
      upsert: false,
    });
  if (
    error &&
    error.statusCode !== "409" &&
    !/already exists|duplicate/i.test(error.message)
  ) {
    if (
      error.statusCode === "413" ||
      /exceed|too large|maximum.*size/i.test(error.message)
    )
      throw new Error("This file exceeds the storage service’s upload limit.");
    throw new Error("The file could not be uploaded. Please try again.");
  }
}
