import { createServerFn } from "@tanstack/react-start";
import { sql } from "drizzle-orm";
import { getDb } from "../../db";
import { writerPresence, writerProfiles } from "../../db/schema";
import { requireWriterAccount } from "./identity.functions";

export const recordWriterActivity = createServerFn({ method: "POST" })
  .middleware([requireWriterAccount])
  .handler(async ({ context }) => {
    await getDb().execute(sql`
      insert into ${writerPresence} (writer_id, last_seen_at)
        select ${writerProfiles.userId}, now()
        from ${writerProfiles}
        where ${writerProfiles.userId} = ${context.user.id}
          and ${writerProfiles.status} <> 'blocked'
      on conflict (writer_id) do update
        set last_seen_at = excluded.last_seen_at
        where ${writerPresence.lastSeenAt} < excluded.last_seen_at - interval '15 seconds'
    `);
    return null;
  });
