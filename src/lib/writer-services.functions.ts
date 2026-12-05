import { createServerFn } from "@tanstack/react-start";
import {
  and,
  desc,
  eq,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../db";
import {
  writerAnnouncements,
  writerAssessments,
  writerPayoutAccounts,
  writerProfiles,
  writerSupportTickets,
  writerTicketMessages,
} from "../../db/schema";
import { writerChatFields } from "./writer-private-files";
import {
  writerChatAttachmentValues,
  writerChatAttachmentView,
} from "./writer-private-files.server";
import { writerAccountBlocked } from "./portal-access";
import {
  requireAdmin,
  requirePortalSession,
  requireWriter,
  requireWriterAccount,
  type SessionUser,
} from "./identity.functions";
import { supportNameInput, supportNameRequired } from "./support-name";
import { normalizeWriterPhone } from "./writer-phone";
import {
  greetWriter,
  writerPayoutMethods,
  writerTicketCategories,
} from "./writers";
import { ensureActiveWriter, type WriterDb } from "./writers.server";

export const saveWriterPhone = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(
    z.object({
      phone: z.string().trim().max(40),
      country: z.string().length(2).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const contact = normalizeWriterPhone(data.phone, data.country);
    if (!contact)
      throw new Error("Enter a valid phone number for the selected country.");
    const [updated] = await getDb()
      .update(writerProfiles)
      .set({ phone: contact.phone, phoneCountry: contact.country })
      .where(
        and(
          eq(writerProfiles.userId, context.user.id),
          eq(writerProfiles.status, "active"),
        ),
      )
      .returning({ id: writerProfiles.userId });
    if (!updated) throw new Error("Your writer profile is unavailable.");
  });

const payoutVersion = sql<string>`extract(epoch from ${writerPayoutAccounts.updatedAt})::text`;
const payoutSnapshotInput = z.object({
  revision: z.number().int().positive(),
  version: z
    .string()
    .max(32)
    .regex(/^\d+(\.\d+)?$/),
});

function payoutSnapshot(
  writerId: string,
  snapshot: z.infer<typeof payoutSnapshotInput>,
) {
  return and(
    eq(writerPayoutAccounts.writerId, writerId),
    eq(writerPayoutAccounts.revision, snapshot.revision),
    eq(payoutVersion, snapshot.version),
  );
}

const payoutView = {
  method: writerPayoutAccounts.method,
  email: writerPayoutAccounts.email,
  revision: writerPayoutAccounts.revision,
  version: payoutVersion,
  updatedAt: writerPayoutAccounts.updatedAt,
  confirmedAt: writerPayoutAccounts.confirmedAt,
};

export const getWriterPayout = createServerFn({ method: "GET" })
  .middleware([requireWriter])
  .handler(async ({ context }) => {
    const db = getDb();
    await ensureActiveWriter(db, context.user.id);
    const [account] = await db
      .select(payoutView)
      .from(writerPayoutAccounts)
      .where(eq(writerPayoutAccounts.writerId, context.user.id));
    return account
      ? {
          ...account,
          updatedAt: account.updatedAt.toISOString(),
          confirmedAt: account.confirmedAt?.toISOString() ?? null,
        }
      : null;
  });

export const submitWriterPayout = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(
    z.object({
      method: z.enum(writerPayoutMethods),
      email: z.string().trim().max(320).pipe(z.email()),
    }),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      await ensureActiveWriter(tx, context.user.id, true);
      const [entry] = await tx
        .insert(writerPayoutAccounts)
        .values({ writerId: context.user.id, ...data })
        .onConflictDoUpdate({
          target: writerPayoutAccounts.writerId,
          set: {
            ...data,
            updatedAt: sql`now()`,
            revision: sql`${writerPayoutAccounts.revision} + 1`,
          },
          setWhere: isNull(writerPayoutAccounts.confirmedAt),
        })
        .returning();
      if (!entry)
        throw new Error(
          "Your payout details are locked. Open a payout ticket and ask Support to unlock them.",
        );
    }),
  );

export const listWriterPayoutsForStaff = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const rows = await getDb()
      .select({
        ...payoutView,
        writerId: writerPayoutAccounts.writerId,
        writer: writerProfiles.name,
      })
      .from(writerPayoutAccounts)
      .innerJoin(
        writerProfiles,
        eq(writerProfiles.userId, writerPayoutAccounts.writerId),
      )
      .orderBy(
        sql`${writerPayoutAccounts.confirmedAt} is not null`,
        desc(writerPayoutAccounts.updatedAt),
      );
    return rows.map(({ updatedAt, confirmedAt, ...row }) => ({
      ...row,
      updatedAt: updatedAt.toISOString(),
      confirmedAt: confirmedAt?.toISOString() ?? null,
    }));
  });

export const reviewWriterPayout = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    payoutSnapshotInput.extend({
      writerId: z.uuid(),
      confirm: z.boolean(),
    }),
  )
  .handler(async ({ data, context }) => {
    const [reviewed] = await getDb()
      .update(writerPayoutAccounts)
      .set({
        confirmedAt: data.confirm ? sql`now()` : null,
        reviewedBy: context.user.id,
        revision: sql`${writerPayoutAccounts.revision} + 1`,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          payoutSnapshot(data.writerId, data),
          data.confirm
            ? isNull(writerPayoutAccounts.confirmedAt)
            : isNotNull(writerPayoutAccounts.confirmedAt),
        ),
      )
      .returning({ writerId: writerPayoutAccounts.writerId });
    if (!reviewed)
      throw new Error(
        "These payout details changed. Refresh the list and review them again.",
      );
  });

export const sendWriterAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(
    z.object({
      title: z.string().trim().min(1).max(120),
      body: z.string().trim().min(1).max(10_000),
    }),
  )
  .handler(async ({ data, context }) => {
    await getDb()
      .insert(writerAnnouncements)
      .values({ ...data, createdBy: context.user.id });
  });

export const listWriterAnnouncementsForStaff = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const announcements = await getDb()
      .select({
        id: writerAnnouncements.id,
        title: writerAnnouncements.title,
        body: writerAnnouncements.body,
        at: writerAnnouncements.createdAt,
      })
      .from(writerAnnouncements)
      .where(isNull(writerAnnouncements.removedAt))
      .orderBy(
        desc(writerAnnouncements.createdAt),
        desc(writerAnnouncements.id),
      );
    return announcements.map(({ at, ...item }) => ({
      ...item,
      at: at.toISOString(),
    }));
  });

export const deleteWriterAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data, context }) => {
    await getDb()
      .update(writerAnnouncements)
      .set({ removedAt: sql`now()`, removedBy: context.user.id })
      .where(
        and(
          eq(writerAnnouncements.id, data.id),
          isNull(writerAnnouncements.removedAt),
        ),
      );
  });

export const readWriterAnnouncements = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .validator(z.object({ through: z.uuid() }))
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const [announcement] = await tx
        .select({ at: writerAnnouncements.createdAt })
        .from(writerAnnouncements)
        .where(eq(writerAnnouncements.id, data.through));
      if (!announcement) return;
      await tx
        .update(writerProfiles)
        .set({
          announcementsReadAt: sql`greatest(${writerProfiles.announcementsReadAt}, ${announcement.at.toISOString()}::timestamptz)`,
        })
        .where(
          and(
            eq(writerProfiles.userId, context.user.id),
            eq(writerProfiles.status, "active"),
          ),
        );
    }),
  );

const ticketInput = z.object({ id: z.uuid() });
const ticketMessageInput = ticketInput.extend({
  messageId: z.number().int().positive().max(2147483647),
});
const ticketView = {
  id: writerSupportTickets.id,
  category: writerSupportTickets.category,
  subject: writerSupportTickets.subject,
  status: writerSupportTickets.status,
  updatedAt: writerSupportTickets.updatedAt,
};

async function openManagerThread(db: WriterDb, writerId: string) {
  await ensureActiveWriter(db, writerId, true);
  await db
    .insert(writerSupportTickets)
    .values({
      writerId,
      category: "writer-manager",
      subject: "Writer Manager",
    })
    .onConflictDoNothing();
  const [ticket] = await db
    .select({ id: writerSupportTickets.id })
    .from(writerSupportTickets)
    .where(
      and(
        eq(writerSupportTickets.writerId, writerId),
        eq(writerSupportTickets.category, "writer-manager"),
      ),
    );
  return { id: ticket.id };
}

export const openMyWriterManagerChat = createServerFn({ method: "POST" })
  .middleware([requireWriter])
  .handler(({ context }) =>
    getDb().transaction((tx) => openManagerThread(tx, context.user.id)),
  );

export const openStaffWriterManagerChat = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(z.object({ writerId: z.uuid() }))
  .handler(({ data }) =>
    getDb().transaction((tx) => openManagerThread(tx, data.writerId)),
  );

function ticketUnread(db: WriterDb, other: "staff" | "writer") {
  return db
    .select({
      ticketId: writerTicketMessages.ticketId,
      count: sql<number>`count(*)::integer`.as("count"),
    })
    .from(writerTicketMessages)
    .where(
      and(
        eq(writerTicketMessages.sender, other),
        isNull(writerTicketMessages.readAt),
        isNull(writerTicketMessages.removedAt),
      ),
    )
    .groupBy(writerTicketMessages.ticketId)
    .as("unread_ticket_messages");
}

async function writerTicketScope(db: WriterDb, writerId: string, lock = false) {
  const statusQuery = db
    .select({ status: writerProfiles.status })
    .from(writerProfiles)
    .where(eq(writerProfiles.userId, writerId));
  const [writer] = lock ? await statusQuery.for("share") : await statusQuery;
  if (writer?.status === "active") return "workspace";
  if (writer?.status === "restricted") return "account-verification";
  if (writer?.status === "blocked") throw new Error(writerAccountBlocked);
  if (writer?.status === "pending") {
    const [review] = await db
      .select({ writerId: writerAssessments.writerId })
      .from(writerAssessments)
      .where(
        and(
          eq(writerAssessments.writerId, writerId),
          or(
            isNotNull(writerAssessments.essaySubmittedAt),
            isNotNull(writerAssessments.documentsSubmittedAt),
          ),
          isNull(writerAssessments.declinedAt),
        ),
      );
    if (review) return "application-review";
  }
  throw new Error(
    "You can open an application review ticket once your application is ready for review.",
  );
}

async function ticketAccess(
  db: WriterDb,
  user: SessionUser,
  id: string,
  lock = false,
) {
  const staff = user.isAdmin && !user.isWriter;
  if (!staff && (!user.isWriter || user.isAdmin))
    throw new Error("This ticket is unavailable.");
  const scope = staff ? null : await writerTicketScope(db, user.id, lock);
  const query = db
    .select(ticketView)
    .from(writerSupportTickets)
    .where(
      and(
        eq(writerSupportTickets.id, id),
        staff ? undefined : eq(writerSupportTickets.writerId, user.id),
        scope && scope !== "workspace"
          ? eq(writerSupportTickets.category, scope)
          : undefined,
      ),
    );
  const [ticket] = lock ? await query.for("update") : await query;
  if (!ticket) throw new Error("This ticket is unavailable.");
  return { ticket, sender: staff ? ("staff" as const) : ("writer" as const) };
}

export const listWriterTickets = createServerFn({ method: "GET" })
  .middleware([requireWriterAccount])
  .handler(async ({ context }) => {
    const db = getDb();
    const scope = await writerTicketScope(db, context.user.id);
    const unread = ticketUnread(db, "staff");
    const tickets = await db
      .select({
        ...ticketView,
        unread: sql<number>`coalesce(${unread.count}, 0)`,
      })
      .from(writerSupportTickets)
      .leftJoin(unread, eq(unread.ticketId, writerSupportTickets.id))
      .where(
        and(
          eq(writerSupportTickets.writerId, context.user.id),
          scope === "workspace"
            ? undefined
            : eq(writerSupportTickets.category, scope),
        ),
      )
      .orderBy(
        desc(writerSupportTickets.updatedAt),
        desc(writerSupportTickets.id),
      );
    return tickets.map((ticket) => ({
      ...ticket,
      updatedAt: ticket.updatedAt.toISOString(),
    }));
  });

export const listWriterTicketsForStaff = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const db = getDb();
    const unread = ticketUnread(db, "writer");
    const tickets = await db
      .select({
        ...ticketView,
        unread: sql<number>`coalesce(${unread.count}, 0)`,
        writer: writerProfiles.name,
      })
      .from(writerSupportTickets)
      .leftJoin(unread, eq(unread.ticketId, writerSupportTickets.id))
      .innerJoin(
        writerProfiles,
        eq(writerProfiles.userId, writerSupportTickets.writerId),
      )
      .orderBy(
        sql`${writerSupportTickets.status} = 'resolved'`,
        desc(writerSupportTickets.updatedAt),
      );
    return tickets.map((ticket) => ({
      ...ticket,
      updatedAt: ticket.updatedAt.toISOString(),
    }));
  });

export const createWriterTicket = createServerFn({ method: "POST" })
  .middleware([requireWriterAccount])
  .validator(
    writerChatFields
      .extend({
        category: z.enum(writerTicketCategories),
        subject: z.string().trim().min(1).max(100),
      })
      .refine(
        ({ body, attachment }) => Boolean(body || attachment),
        "Write a message or attach a file.",
      ),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const scope = await writerTicketScope(tx, context.user.id, true);
      if (data.category === "writer-manager")
        throw new Error("Open Writer Manager from the chat menu.");
      if (scope === "account-verification" && data.category !== scope)
        throw new Error(
          "Choose Account verification for questions about this request.",
        );
      if (scope === "application-review" && data.category !== scope)
        throw new Error(
          "Choose Application review for questions about your writer application.",
        );
      if (
        scope === "workspace" &&
        (data.category === "application-review" ||
          data.category === "account-verification")
      )
        throw new Error("Choose a category for your support request.");
      if (data.attachment) {
        const [existing] = await tx
          .select({ id: writerSupportTickets.id })
          .from(writerTicketMessages)
          .innerJoin(
            writerSupportTickets,
            eq(writerSupportTickets.id, writerTicketMessages.ticketId),
          )
          .where(
            and(
              eq(writerTicketMessages.attachmentId, data.attachment.id),
              eq(writerSupportTickets.writerId, context.user.id),
            ),
          );
        if (existing) return existing;
      }
      const attachment = await writerChatAttachmentValues(
        tx,
        context.user.id,
        data.attachment,
      );
      const [ticket] = await tx
        .insert(writerSupportTickets)
        .values({
          writerId: context.user.id,
          category: data.category,
          subject: data.subject,
        })
        .returning();
      await tx.insert(writerTicketMessages).values({
        ticketId: ticket.id,
        sender: "writer",
        body: data.body,
        ...attachment,
      });
      return { id: ticket.id };
    }),
  );

export const getWriterTicketThread = createServerFn({ method: "GET" })
  .middleware([requirePortalSession])
  .validator(ticketInput)
  .handler(async ({ data, context }) => {
    const db = getDb();
    await ticketAccess(db, context.user, data.id);
    const messages = await db
      .select({
        message: writerTicketMessages,
        writerName: writerProfiles.name,
      })
      .from(writerTicketMessages)
      .innerJoin(
        writerSupportTickets,
        eq(writerSupportTickets.id, writerTicketMessages.ticketId),
      )
      .innerJoin(
        writerProfiles,
        eq(writerProfiles.userId, writerSupportTickets.writerId),
      )
      .where(
        and(
          eq(writerTicketMessages.ticketId, data.id),
          isNull(writerTicketMessages.removedAt),
        ),
      )
      .orderBy(desc(writerTicketMessages.id))
      .limit(200);
    return messages.reverse().map(({ message: item, writerName }) => ({
      id: item.id,
      sender: item.sender,
      supportName: item.supportName,
      writerName: item.sender === "writer" ? writerName : null,
      attachment: writerChatAttachmentView("ticket", item),
      body: item.body,
      at: item.createdAt.toISOString(),
      readAt: item.readAt?.toISOString() ?? null,
    }));
  });

export const sendWriterTicketReply = createServerFn({ method: "POST" })
  .middleware([requirePortalSession])
  .validator(
    ticketInput
      .extend(writerChatFields.shape)
      .refine(
        ({ body, attachment }) => Boolean(body || attachment),
        "Write a message or attach a file.",
      ),
  )
  .handler(({ data, context }) =>
    getDb().transaction(async (tx) => {
      const { ticket, sender } = await ticketAccess(
        tx,
        context.user,
        data.id,
        true,
      );
      if (ticket.status !== "open")
        throw new Error("This ticket has been resolved.");
      if (data.attachment && sender !== "writer")
        throw new Error("Only writers can attach files in this conversation.");
      const attachment = await writerChatAttachmentValues(
        tx,
        context.user.id,
        data.attachment,
      );
      const supportName =
        sender === "staff"
          ? supportNameInput.safeParse(
              context.user.supportName ?? context.user.name?.split(/\s+/, 1)[0],
            )
          : undefined;
      if (supportName && !supportName.success)
        throw new Error(supportNameRequired);
      const [message] = await tx
        .insert(writerTicketMessages)
        .values({
          ticketId: data.id,
          sender,
          supportName: supportName?.data,
          body: sender === "staff" ? greetWriter(data.body) : data.body,
          ...attachment,
        })
        .onConflictDoNothing({ target: writerTicketMessages.attachmentId })
        .returning();
      if (!message && data.attachment) {
        const [existing] = await tx
          .select({ id: writerTicketMessages.id })
          .from(writerTicketMessages)
          .where(
            and(
              eq(writerTicketMessages.attachmentId, data.attachment.id),
              eq(writerTicketMessages.ticketId, data.id),
            ),
          );
        if (!existing)
          throw new Error(
            "Choose the attachment again to send it in this conversation.",
          );
        return;
      }
      await tx
        .update(writerSupportTickets)
        .set({ updatedAt: sql`now()` })
        .where(eq(writerSupportTickets.id, data.id));
    }),
  );

export const markWriterTicketRead = createServerFn({ method: "POST" })
  .middleware([requirePortalSession])
  .validator(ticketMessageInput)
  .handler(async ({ data, context }) => {
    const db = getDb();
    const { sender } = await ticketAccess(db, context.user, data.id);
    await db
      .update(writerTicketMessages)
      .set({ readAt: sql`now()` })
      .where(
        and(
          eq(writerTicketMessages.ticketId, data.id),
          lte(writerTicketMessages.id, data.messageId),
          ne(writerTicketMessages.sender, sender),
          isNull(writerTicketMessages.removedAt),
          isNull(writerTicketMessages.readAt),
        ),
      );
  });

export const removeWriterTicketReply = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(ticketMessageInput)
  .handler(async ({ data, context }) => {
    await getDb()
      .update(writerTicketMessages)
      .set({ removedAt: sql`now()`, removedBy: context.user.id })
      .where(
        and(
          eq(writerTicketMessages.ticketId, data.id),
          eq(writerTicketMessages.id, data.messageId),
          eq(writerTicketMessages.sender, "staff"),
          isNull(writerTicketMessages.removedAt),
        ),
      );
  });

export const setWriterTicketStatus = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator(ticketInput.extend({ status: z.enum(["open", "resolved"]) }))
  .handler(async ({ data }) => {
    await getDb()
      .update(writerSupportTickets)
      .set({ status: data.status, updatedAt: sql`now()` })
      .where(
        and(
          eq(writerSupportTickets.id, data.id),
          ne(writerSupportTickets.category, "writer-manager"),
        ),
      );
  });
