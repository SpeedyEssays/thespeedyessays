import { createServerFn } from "@tanstack/react-start";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  orders,
  writerApplications,
  writerAssignments,
  writerExtensions,
  writerFiles,
  writerMessages,
  writerProfiles,
} from "../../db/schema";
import { requireAdmin } from "./identity.functions";
import { orderCode, orderIdFromCode } from "./orders";
import { marketOrderFilter } from "./writers.server";
import type { WriterFileKind } from "./writers";

const kinds = [
  "all",
  "applicants",
  "assignment",
  "extension",
  "submission",
  "message",
] as const;
const pageSize = 10;
const activityInput = z.object({
  kind: z.enum(kinds),
  order: z.string().trim().max(20),
  page: z.number().int().min(1).max(10_000),
});

export const listStaffWriterActivity = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(activityInput)
  .handler(async ({ data }) => {
    const db = getDb();
    const orderId = data.order
      ? orderIdFromCode(
          /^\d+$/.test(data.order) ? "SE-" + data.order : data.order,
        )
      : null;
    const { rows } = await db.execute<{
      id: string;
      orderId: number;
      kind: Exclude<(typeof kinds)[number], "all">;
      amount: number | null;
      name: string | null;
      fileKind: WriterFileKind | null;
      decision: "offered" | "accepted" | null;
      at: Date;
    }>(sql`
      with activity as (
        select 'applicants' as kind, 'a:' || orders.id as id, orders.id as order_id,
          count(*)::integer as amount, null::text as name, null::text as file_kind,
          null::text as decision, max(writer_applications.applied_at) as activity_at
        from ${writerApplications}
        join ${orders} on orders.id = writer_applications.order_id
        join ${writerProfiles} on writer_profiles.user_id = writer_applications.writer_id
        where writer_profiles.status = 'active' and ${marketOrderFilter(db, new Date())}
        group by orders.id
        union all
        select 'assignment', 'w:' || writer_assignments.id, writer_assignments.order_id,
          null, writer_profiles.name, null, writer_assignments.decision,
          coalesce(writer_assignments.decided_at, writer_assignments.assigned_at)
        from ${writerAssignments}
        join ${writerProfiles} on writer_profiles.user_id = writer_assignments.writer_id
        join ${orders} on orders.id = writer_assignments.order_id
        where writer_assignments.released_at is null
          and writer_assignments.decision in ('offered', 'accepted') and orders.status <> 'cancelled'
        union all
        select 'extension', 'e:' || writer_extensions.id, writer_assignments.order_id,
          null, writer_profiles.name, null, null, writer_extensions.requested_at
        from ${writerExtensions}
        join ${writerAssignments} on writer_assignments.id = writer_extensions.assignment_id
        join ${writerProfiles} on writer_profiles.user_id = writer_assignments.writer_id
        where writer_extensions.status = 'pending' and writer_assignments.released_at is null
        union all
        select 'submission', 's:' || writer_files.id, writer_assignments.order_id,
          null, writer_files.name, writer_files.kind, null, writer_files.created_at
        from ${writerFiles}
        join ${writerAssignments} on writer_assignments.id = writer_files.assignment_id
        union all
        select 'message', 'm:' || writer_assignments.order_id, writer_assignments.order_id,
          count(*)::integer, null, null, null, max(writer_messages.created_at)
        from ${writerMessages}
        join ${writerAssignments} on writer_assignments.id = writer_messages.assignment_id
        where writer_messages.sender = 'writer' and writer_messages.channel = 'team'
          and writer_messages.read_at is null and writer_assignments.released_at is null
        group by writer_assignments.order_id
      )
      select id, order_id as "orderId", kind, amount, name, file_kind as "fileKind", decision, activity_at as at
      from activity
      where (${data.kind} = 'all' or kind = ${data.kind})
        and (${!data.order} or order_id = ${orderId ?? 0})
      order by activity_at desc, id desc
      limit ${pageSize + 1} offset ${(data.page - 1) * pageSize}
    `);
    return {
      rows: rows.slice(0, pageSize).map(({ orderId: id, at, ...row }) => ({
        ...row,
        code: orderCode(id),
        at: new Date(at).toISOString(),
      })),
      hasNext: rows.length > pageSize,
    };
  });
