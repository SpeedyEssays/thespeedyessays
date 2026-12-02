import { createServerFn } from "@tanstack/react-start";
import { readPortalSession } from "@/lib/session.server";
import { getWriterProfile } from "@/lib/writers.server";

export const getWriterAccess = createServerFn({ method: "GET" }).handler(
  async () => {
    const { user, problem } = await readPortalSession();
    if (!user?.isWriter || user.isAdmin)
      return { signedIn: false, status: problem ?? "signed-out" } as const;
    const profile = await getWriterProfile(user.id);
    return { signedIn: true, status: profile?.status ?? "pending" } as const;
  },
);
