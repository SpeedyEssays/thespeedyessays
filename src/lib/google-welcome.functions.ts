import { createServerFn } from "@tanstack/react-start";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db";
import { googleWelcomeEmails } from "../../db/schema";
import { queueAccountEmails } from "./auth-email-delivery.server";
import { emailSiteOrigin, gmailSenderConfig } from "./gmail-sender.server";
import { customerWelcomeMessage } from "./customer-welcome.server";
import { requireCustomer } from "./identity.functions";

export const sendGoogleWelcome = createServerFn({ method: "POST" })
  .middleware([requireCustomer])
  .handler(async ({ context }) => {
    const user = context.user;
    const origin = emailSiteOrigin();
    if (!origin || !gmailSenderConfig())
      throw new Error("Welcome email delivery is unavailable.");
    await getDb().transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('speedyessays:google-welcome'), hashtext(${user.id}))`,
      );
      const [handled] = await tx
        .select({ userId: googleWelcomeEmails.userId })
        .from(googleWelcomeEmails)
        .where(eq(googleWelcomeEmails.userId, user.id));
      if (handled) return;
      const { rows } = await tx.execute<{ id: string }>(sql`
        select id from auth.users where id = ${user.id}::uuid
          and email_confirmed_at is not null and deleted_at is null
          and raw_app_meta_data->>'provider' = 'google'
          and (banned_until is null or banned_until <= now())`);
      if (!rows.length) return;
      await queueAccountEmails(`google-welcome-${user.id}`, [
        customerWelcomeMessage(
          { id: `welcome:google:${user.id}`, to: user.email, name: user.name },
          origin,
        ),
      ]);
      await tx.insert(googleWelcomeEmails).values({ userId: user.id });
    });
    return { ok: true };
  });
