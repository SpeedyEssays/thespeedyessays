import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdmin } from "./identity.functions";
import { supabaseServerClient } from "./session.server";
import { supabaseConfig, useSupabase } from "./supabase-config";
import { getWriterGmailConnection } from "./writer-gmail.server";

export const inviteWriter = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z.object({
      name: z.string().trim().min(1).max(100),
      email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!useSupabase)
      throw new Error(
        "Writer invitations are unavailable in this environment.",
      );
    const { config } = await getWriterGmailConnection();
    if (!config)
      throw new Error(
        "Connect the WritersWave Gmail sender before sending an invitation.",
      );

    const {
      data: { session },
    } = await supabaseServerClient().auth.getSession();
    if (!session || session.user.id !== context.user.id)
      throw new Error("Sign in to Staff again to send an invitation.");

    const { url, key } = supabaseConfig();
    const response = await fetch(
      new URL("/functions/v1/writer-invitation", url),
      {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      },
    ).catch(() => null);
    if (response?.status === 204) return;
    if (response?.status === 409)
      throw new Error("An account already uses this email address.");
    if (response?.status === 429)
      throw new Error(
        "Wait a few minutes before requesting another invitation.",
      );
    if (response?.status === 401 || response?.status === 403)
      throw new Error("Sign in to Staff again to send an invitation.");
    throw new Error("The invitation couldn’t be queued. Try again shortly.");
  });
