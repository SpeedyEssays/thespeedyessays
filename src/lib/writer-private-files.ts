import { z } from "zod";

export const writerPrivateBucket = "writerswave-private";
export const writerPrivateFileLimit = 20 * 1024 * 1024;

const types = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
} as const;

export type WriterFileExtension = keyof typeof types;
export const writerEvidenceFormats = [
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
] as const;
export const writerSampleFormats = ["pdf", "docx"] as const;
export const writerChatFormats = [
  ...writerEvidenceFormats,
  "docx",
  "txt",
] as const;
export function writerFileAccept(formats: readonly WriterFileExtension[]) {
  return formats.map((extension) => "." + extension).join(",");
}

export function privateWriterMimeType(
  name: string,
  formats: readonly WriterFileExtension[],
) {
  const extension = formats.find((ext) =>
    name.toLowerCase().endsWith("." + ext),
  );
  return extension ? types[extension] : null;
}

export const writerPrivateUploadInput = z.object({
  id: z.uuid(),
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine(
      (name) =>
        !/[\\/]/.test(name) &&
        [...name].every(
          (character) => character >= " " && character.charCodeAt(0) !== 127,
        ),
      "Choose a valid file name.",
    ),
  size: z.number().int().positive().max(writerPrivateFileLimit),
});

export type WriterPrivateUpload = z.infer<typeof writerPrivateUploadInput>;
export type WriterPrivatePurpose = "application" | "chat" | "support";
export function writerPrivateObjectPath(
  folderId: string,
  purpose: WriterPrivatePurpose,
  id: string,
) {
  return folderId + "/" + purpose + "/" + id;
}

export function checkWriterPrivateFile(
  file: File,
  formats: readonly WriterFileExtension[],
) {
  return (
    writerPrivateUploadInput.shape.name.safeParse(file.name).success &&
    file.size > 0 &&
    file.size <= writerPrivateFileLimit &&
    privateWriterMimeType(file.name.trim(), formats) !== null
  );
}

export const writerChatFields = z.object({
  body: z.string().trim(),
  attachment: writerPrivateUploadInput.optional(),
});

export const writerSupportFileKinds = [
  "inspection",
  "originality",
  "grammar",
  "other",
] as const;
export type WriterSupportFileKind = (typeof writerSupportFileKinds)[number];
export const writerSupportFileLabels: Record<WriterSupportFileKind, string> = {
  inspection: "Inspection report",
  originality: "AI or originality report",
  grammar: "Grammar report",
  other: "Other feedback",
};

export type WriterSupportFileView = WriterPrivateUpload & {
  kind: WriterSupportFileKind;
  at: string;
  writerName: string;
};
