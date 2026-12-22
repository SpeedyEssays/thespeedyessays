import { createServerFn } from "@tanstack/react-start";
import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  orderFiles,
  orders,
  writerApplications,
  writerAssignments,
  writerExtensions,
  writerFiles,
  writerMessages,
  writerProfiles,
} from "../../db/schema";
import { requireAdmin } from "./identity.functions";
import { orderCode, orderIdFromCode, type OrderStatus } from "./orders";
import { openWriterOrderStatuses } from "./writers";

const filters = [
  "all",
  "review",
  "messages",
  "extensions",
  "unassigned",
] as const;
const pageSize = 10;
const activityInput = z.object({
  filter: z.enum(filters),
  order: z.string().trim().max(20),
  page: z.number().int().min(1).max(10_000),
});

export const listStaffWriterActivity = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .validator(activityInput)
  .handler(async ({ data }) => {
    const orderId = data.order
      ? orderIdFromCode(
          /^\d+$/.test(data.order) ? "SE-" + data.order : data.order,
        )
      : null;
    if (data.order && orderId === null) return { rows: [], hasNext: false };

    const open = inArray(orders.status, openWriterOrderStatuses);
    const matching = {
      all: sql`true`,
      review: sql`submission.kind is not null`,
      messages: sql`messages.unread > 0`,
      extensions: sql`extension.id is not null`,
      unassigned: sql`assignment.id is null and ${open}`,
    }[data.filter];
    const { rows } = await getDb().execute<{
      id: number;
      topic: string;
      status: OrderStatus;
      writer: string | null;
      deadline: Date | null;
      decision: "offered" | "accepted" | null;
      review: "draft" | "final" | null;
      unread: number;
      extension: boolean;
      applicants: number;
      updatedAt: Date;
    }>(sql`
      select orders.id, orders.topic, orders.status, writer.name as writer,
        assignment.decision, assignment.due_at as deadline,
        submission.kind as review, messages.unread, extension.id is not null as extension,
        applicants.total as applicants,
        greatest(orders.updated_at, assignment.assigned_at, assignment.decided_at,
          latest_file.created_at, extension.requested_at, messages.last_at, applicants.last_at) as "updatedAt"
      from ${orders}
      left join ${writerAssignments} assignment on assignment.order_id = orders.id
        and assignment.released_at is null and assignment.decision in ('accepted', 'offered')
      left join ${writerProfiles} writer on writer.user_id = assignment.writer_id
      left join ${writerExtensions} extension on extension.assignment_id = assignment.id
        and extension.status = 'pending' and ${open}
      left join lateral (
        select file.kind
        from (
          select distinct on (upload.kind) upload.kind, upload.blob_key
          from ${writerFiles} upload
          where upload.assignment_id = assignment.id and assignment.decision = 'accepted' and ${open}
            and upload.kind in ('final', 'draft')
            and upload.created_at > coalesce(orders.delivered_at, '-infinity'::timestamptz)
            and upload.created_at >= coalesce(assignment.revision_started_at,
              case when orders.status = 'revision' then orders.updated_at end, '-infinity'::timestamptz)
          order by upload.kind, upload.created_at desc, upload.id desc
        ) file
        where file.kind = 'final' or not exists (
          select 1 from ${orderFiles} shared
          where shared.blob_key = file.blob_key and shared.removed_at is null
        )
        order by (file.kind = 'final') desc
        limit 1
      ) submission on true
      left join lateral (
        select file.created_at from ${writerFiles} file
        where file.assignment_id = assignment.id
        order by file.created_at desc limit 1
      ) latest_file on true
      cross join lateral (
        select count(*) filter (where message.read_at is null)::integer as unread,
          max(message.created_at) as last_at
        from ${writerMessages} message
        where message.assignment_id = assignment.id and message.channel = 'team'
          and message.sender = 'writer' and message.removed_at is null
      ) messages
      cross join lateral (
        select count(*)::integer as total, max(application.applied_at) as last_at
        from ${writerApplications} application
        join ${writerProfiles} applicant on applicant.user_id = application.writer_id
        where assignment.id is null and ${open} and application.order_id = orders.id and applicant.status = 'active'
          and application.tier_revision = applicant.tier_revision
      ) applicants
      where ${orderId === null ? sql`(assignment.id is not null or ${open})` : sql`orders.id = ${orderId}`}
        and ${matching}
      order by case
        when submission.kind = 'final' then 0
        when messages.unread > 0 then 1
        when extension.id is not null then 2
        when submission.kind = 'draft' then 3
        when applicants.total > 0 then 4
        when ${open} then 5
        else 6
      end, "updatedAt" desc, orders.id desc
      limit ${pageSize + 1} offset ${(data.page - 1) * pageSize}
    `);
    return {
      rows: rows
        .slice(0, pageSize)
        .map(({ id, updatedAt, deadline, ...row }) => ({
          ...row,
          code: orderCode(id),
          updatedAt: new Date(updatedAt).toISOString(),
          deadline: deadline ? new Date(deadline).toISOString() : null,
        })),
      hasNext: rows.length > pageSize,
    };
  });
