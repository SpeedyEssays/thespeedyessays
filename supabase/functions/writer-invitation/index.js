/* global Deno, Response, URL */
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { z } from "npm:zod@4.6.7";

const invitation = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
});
const headers = { "Cache-Control": "no-store" };
const writerOrigin =
  Deno.env.get("WRITERSWAVE_ORIGIN") || "https://app.writerswave.workers.dev";
const redirectTo = new URL("/account", writerOrigin).href;

Deno.serve(async (request) => {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const token = request.headers
    .get("Authorization")
    ?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return new Response(null, { status: 401 });

  const url = Deno.env.get("SUPABASE_URL");
  const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
  const key = keys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return new Response(null, { status: 503 });
  const supabase = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const {
    data: { user },
    error: sessionError,
  } = await supabase.auth.getUser(token);
  const roles = user?.app_metadata.roles;
  if (sessionError || !user) return new Response(null, { status: 401 });
  if (
    !user.email_confirmed_at ||
    user.app_metadata.staff_portal_blocked === true ||
    (user.banned_until && Date.parse(user.banned_until) > Date.now()) ||
    !Array.isArray(roles) ||
    !roles.includes("admin") ||
    roles.includes("writer")
  )
    return new Response(null, { status: 403 });

  const input = invitation.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  const { email, name } = input.data;
  const { data: available, error: lookupError } = await supabase.rpc(
    "writer_invitation_available",
    { recipient: email },
  );
  if (lookupError) return new Response(null, { status: 503 });
  if (!available) return new Response(null, { status: 409 });

  const { error } = await supabase.auth.admin.inviteUserByEmail(email, {
    data: { registration_portal: "writerswave", full_name: name },
    redirectTo,
  });
  if (error)
    return new Response(null, {
      status:
        error.code === "email_exists" ? 409 : error.status === 429 ? 429 : 503,
    });
  return new Response(null, { status: 204, headers });
});
