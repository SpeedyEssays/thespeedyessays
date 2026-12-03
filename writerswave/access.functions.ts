import { createServerFn } from "@tanstack/react-start";
import { readPortalSession, signOutBrowserSession } from "@/lib/session.server";
import { getWriterProfile } from "@/lib/writers.server";

export const getWriterAccess = createServerFn({ method: "GET" }).handler(
  async () => {
    const { user, problem } = await readPortalSession();
    const profile =
      user?.isWriter && !user.isAdmin ? await getWriterProfile(user.id) : null;
    if (problem === "blocked" || profile?.status === "blocked") {
      // The portal rejects the account even if upstream session revocation fails.
      await signOutBrowserSession().catch(() => {});
      return { signedIn: false, status: "blocked" } as const;
    }
    if (!user?.isWriter || user.isAdmin)
      return { signedIn: false, status: problem ?? "signed-out" } as const;
    return { signedIn: true, status: profile?.status ?? "pending" } as const;
  },
);
