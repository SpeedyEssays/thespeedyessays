import {
  writerEvidenceFormats,
  writerSampleFormats,
} from "./writer-private-files";

export const writerApplicationKinds = [
  "identity",
  "qualification",
  "apa",
  "mla",
  "chicago",
  "harvard",
] as const;
export type WriterApplicationKind = (typeof writerApplicationKinds)[number];
export const writerIdentityKinds = [
  "national-id",
  "driving-license",
  "passport",
] as const;
export type WriterIdentityKind = (typeof writerIdentityKinds)[number];

export const writerIdentityLabels: Record<WriterIdentityKind, string> = {
  "national-id": "National ID",
  "driving-license": "Driver’s license",
  passport: "Passport",
};

export const writerApplicationLabels: Record<WriterApplicationKind, string> = {
  identity: "Government-issued ID",
  qualification: "Degree or diploma",
  apa: "APA sample",
  mla: "MLA sample",
  chicago: "Chicago sample",
  harvard: "Harvard sample",
};

export function writerApplicationFormats(kind: WriterApplicationKind) {
  return kind === "identity" || kind === "qualification"
    ? writerEvidenceFormats
    : writerSampleFormats;
}

export function hasRequiredWriterDocuments(
  kinds: readonly WriterApplicationKind[],
) {
  const selected = new Set(kinds);
  return (
    selected.has("identity") &&
    selected.has("qualification") &&
    selected.has("apa") &&
    selected.has("mla") &&
    (selected.has("chicago") || selected.has("harvard"))
  );
}

export type WriterApplicationDocument = {
  id: string;
  kind: WriterApplicationKind;
  identityKind: WriterIdentityKind | null;
  name: string;
  size: number;
};
