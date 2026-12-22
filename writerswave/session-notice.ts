import { toast } from "sonner";
import { sessionExpired, writerAccountBlocked } from "@/lib/portal-access";

export type WriterSignInNotice = "blocked" | "expired" | "signed-out";

export function writerSignInNotice(
  value: unknown,
): WriterSignInNotice | undefined {
  if (value === "blocked" || value === "expired" || value === "signed-out")
    return value;
}

export function showWriterSignInNotice(notice: WriterSignInNotice) {
  const options = { id: "writer-session-notice", duration: 7000 };
  if (notice === "blocked") {
    toast.error(writerAccountBlocked, options);
  } else {
    toast.info(
      notice === "expired"
        ? sessionExpired
        : "Your session has ended. Please sign in again.",
      options,
    );
  }
}
