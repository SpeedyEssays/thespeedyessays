import { sql } from "drizzle-orm";
import { writerFinanceEntries, writerPayoutRequests } from "../../db/schema";
import type { WriterDb } from "./writers.server";

export async function writerBalance(db: WriterDb, writerId: string) {
  const { rows } = await db.execute<{ balance: number }>(sql`
    select (
      coalesce((select sum(e.cents) from ${writerFinanceEntries} e where e.writer_id = ${writerId}), 0)
      - coalesce((select sum(r.amount_cents) from ${writerPayoutRequests} r
        where r.writer_id = ${writerId} and r.status <> 'declined'), 0)
    )::float8 as balance
  `);
  return rows[0].balance;
}
