import { storeImmutableFile } from "./files.server";

export async function saveChatAttachment(
  scope: string,
  userId: string,
  data: { file?: File; attachmentId?: string },
) {
  if (!data.file || !data.attachmentId) return {};
  const attachmentKey = `chat/${scope}/${encodeURIComponent(userId)}/${data.attachmentId}`;
  const attachmentName = Array.from(data.file.name, (char) =>
    char < " " || char.charCodeAt(0) === 127 ? "_" : char,
  ).join("");
  await storeImmutableFile(attachmentKey, await data.file.arrayBuffer());
  return { attachmentKey, attachmentName, attachmentSize: data.file.size };
}
