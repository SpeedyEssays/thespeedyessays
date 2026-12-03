import { createServerFn } from "@tanstack/react-start";
import { readPortalSession } from "@/lib/session.server";

export const getWriterAccess = createServerFn({ method: "GET" }).handler(
  async () => {
    const { user, problem } = await readPortalSession();
    if (!user?.isWriter || user.isAdmin)
      return { signedIn: false, status: problem ?? "signed-out" } as const;
    return { signedIn: true, status: user.writerStatus ?? "pending" } as const;
  },
);
