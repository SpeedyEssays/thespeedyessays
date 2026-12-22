import { randomUUID } from 'node:crypto'
import { createServerFn } from '@tanstack/react-start'
import { getCookie, setCookie } from '@tanstack/react-start/server'
import { and, asc, count, desc, eq, exists, gte, isNull, lte, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../../db'
import {
  chatConversations,
  chatMessages,
  chatTyping,
  customerPresence,
  customerNotifications,
  customerProfiles,
  orderMessages,
  orderRequests,
  orders,
  staffAvatars,
  writerAssignments,
  writerMessages,
  writerProfiles,
} from '../../db/schema'
import { activeCustomer, touchCustomerPresence } from './customer-presence.server'
import { findCustomerAccount } from './customers.server'
import { chatAttachmentView, chatMessageInput, readChatFields } from './chat-message'
import { saveChatAttachment } from './chat-files.server'
import { requireAdmin, requireCustomer } from './identity.functions'
import { accountBlocked, staffAccountOnly, writerAccountOnly } from './portal-access'
import { orderCode } from './orders'
import { findAccessibleOrder } from './order-records'
import { readPortalSession, supportChatCookie } from './session.server'
import { supportNameRequired } from './support-name'
import { chatStillVisible } from './website-chat'

const staffThread = z.object({ id: z.uuid() })
const readThrough = z.object({
  through: z.number().int().positive().max(2147483647),
})
const chatEnded = 'This conversation has ended. Start a new chat to send a message.'
const threadFields = {
  id: chatConversations.id,
  closed: chatConversations.closed,
  closedAt: chatConversations.closedAt,
  lastMessageAt: chatConversations.lastMessageAt,
}

type ChatDb = Pick<
  ReturnType<typeof getDb>,
  'select' | 'insert' | 'update' | 'execute'
>
type CustomerIdentity = { id: string; name: string | null; email: string }

async function messagesFor(conversationId: string, guestOnly = false) {
  return getDb()
    .select({
      id: chatMessages.id,
      sender: chatMessages.sender,
      supportName: chatMessages.supportName,
      supportAvatarId: staffAvatars.id,
      body: chatMessages.body,
      viaAva: sql<boolean>`${chatMessages.avaHandoffId} is not null`,
      avaTopic: chatMessages.avaTopic,
      attachmentName: chatMessages.attachmentName,
      attachmentSize: chatMessages.attachmentSize,
      at: chatMessages.createdAt,
      readAt: chatMessages.readAt,
    })
    .from(chatMessages)
    .innerJoin(chatConversations, eq(chatMessages.conversationId, chatConversations.id))
    .leftJoin(staffAvatars, eq(staffAvatars.userId, chatMessages.supportUserId))
    .where(and(
      eq(chatMessages.conversationId, conversationId),
      isNull(chatMessages.removedAt),
      guestOnly ? isNull(chatConversations.userId) : undefined,
    ))
    .orderBy(desc(chatMessages.id))
    .limit(200)
    .then((rows) =>
      rows.reverse().map(({ attachmentName, attachmentSize, ...row }) => ({
        ...row,
        attachment: chatAttachmentView('website', { id: row.id, attachmentName, attachmentSize }),
        at: row.at.toISOString(),
        readAt: row.readAt?.toISOString() ?? null,
      })),
    )
}

function visitorToken() {
  const token = z.uuid().safeParse(getCookie(supportChatCookie))
  return token.success ? token.data : null
}

async function accountConversation(db: ChatDb, userId: string) {
  const [conversation] = await db
    .select(threadFields)
    .from(chatConversations)
    .where(eq(chatConversations.userId, userId))
    .orderBy(asc(chatConversations.closed), desc(chatConversations.lastMessageAt), asc(chatConversations.id))
    .limit(1)
  return conversation
}

async function guestConversation(db: ChatDb, token: string) {
  const [guest] = await db
    .select(threadFields)
    .from(chatConversations)
    .where(
      and(
        eq(chatConversations.visitorToken, token),
        isNull(chatConversations.userId),
      ),
    )
  return guest
}

async function visitorConversation(userId?: string, db?: ChatDb) {
  if (userId) {
    const account = await accountConversation(db ?? getDb(), userId)
    if (account) return { ...account, guestOnly: false }
  }
  const token = visitorToken()
  const guest = token ? await guestConversation(db ?? getDb(), token) : null
  return guest ? { ...guest, guestOnly: true } : null
}

function closedTime(conversation: Pick<typeof chatConversations.$inferSelect, 'closed' | 'closedAt' | 'lastMessageAt'>) {
  return conversation.closed ? (conversation.closedAt ?? conversation.lastMessageAt).toISOString() : null
}

async function openAccountConversation(
  db: ChatDb,
  user: CustomerIdentity,
  token: string | null,
) {
  // Serialize first messages and staff-initiated chats for the same customer.
  await db.execute(
    sql`select pg_advisory_xact_lock(hashtext('speedyessays:chat'), hashtext(${user.id}))`,
  )
  const existing = await accountConversation(db, user.id)
  if (existing && !existing.closed) return { id: existing.id }

  const identity = { userId: user.id, name: user.name, email: user.email }
  if (token && !existing) {
    const [claimed] = await db
      .update(chatConversations)
      .set(identity)
      .where(
        and(
          eq(chatConversations.visitorToken, token),
          isNull(chatConversations.userId),
          eq(chatConversations.closed, false),
        ),
      )
      .returning({ id: chatConversations.id })
    if (claimed) return claimed
  }

  const [created] = await db
    .insert(chatConversations)
    .values({ ...identity, visitorToken: randomUUID() })
    .returning()
  return { id: created.id }
}

async function openGuestConversation(db: ChatDb, token: string | null) {
  let nextToken: string = randomUUID()
  if (token) {
    await db.execute(sql`select pg_advisory_xact_lock(hashtext('speedyessays:guest-chat'), hashtext(${token}))`)
    const existing = await guestConversation(db, token)
    if (existing && !existing.closed) return { id: existing.id, visitorToken: token }
    if (existing) {
      // Keep this browser's cookie usable across tabs without reopening the old thread.
      await db.update(chatConversations).set({ visitorToken: randomUUID() }).where(eq(chatConversations.id, existing.id))
      nextToken = token
    }
  }
  const [created] = await db
    .insert(chatConversations)
    .values({ visitorToken: nextToken })
    .returning()
  return { id: created.id, visitorToken: created.visitorToken }
}

async function visitorChatUser() {
  const { user, problem } = await readPortalSession()
  if (problem === 'blocked') throw new Error(accountBlocked)
  if (user?.isAdmin) throw new Error(staffAccountOnly)
  if (user?.isWriter) throw new Error(writerAccountOnly)
  return user
}

export const readVisitorChat = createServerFn({ method: 'GET' }).handler(
  async () => {
    const user = await visitorChatUser()
    if (user) await touchCustomerPresence(user.id).catch(() => {})
    const conversation = await visitorConversation(user?.id)
    const closedAt = conversation && closedTime(conversation)
    if (!conversation || !chatStillVisible(closedAt)) return { id: null, closedAt: null, messages: [] }
    return {
      id: conversation.id,
      closedAt,
      messages: await messagesFor(conversation.id, conversation.guestOnly),
    }
  },
)

async function endChat(id: string, guestOnly = false) {
  await getDb().update(chatConversations)
    .set({ closed: true, closedAt: sql`now()` })
    .where(and(
      eq(chatConversations.id, id),
      eq(chatConversations.closed, false),
      guestOnly ? isNull(chatConversations.userId) : undefined,
    ))
  return { ok: true }
}

export const endVisitorChat = createServerFn({ method: 'POST' })
  .validator(staffThread)
  .handler(async ({ data }) => {
    const user = await visitorChatUser()
    const conversation = await visitorConversation(user?.id)
    if (conversation?.id !== data.id) throw new Error('Conversation not found.')
    return endChat(conversation.id, conversation.guestOnly)
  })

export const endSupportChat = createServerFn({ method: 'POST' })
  .middleware([requireAdmin])
  .validator(staffThread)
  .handler(({ data }) => endChat(data.id))

const typingTarget = z.object({
  scope: z.enum(['website', 'order']),
  id: z.string().min(1).max(36),
}).refine(({ scope, id }) => scope === 'website' ? z.uuid().safeParse(id).success : id.length <= 20)

export type ChatTypingTarget = z.infer<typeof typingTarget>

async function typingThread({ scope, id }: ChatTypingTarget) {
  const { user, problem } = await readPortalSession()
  if (problem || user?.isWriter) return null
  const side = user?.isAdmin ? 'support' : 'customer'

  if (scope === 'order') {
    const order = user && await findAccessibleOrder(id, user)
    return order ? { scope, threadId: String(order.id), side } : null
  }

  const [conversation] = user?.isAdmin
    ? await getDb().select({ id: chatConversations.id }).from(chatConversations)
      .where(and(eq(chatConversations.id, id), eq(chatConversations.closed, false))).limit(1)
    : [await visitorConversation(user?.id)]
  if (conversation?.id !== id || ('closed' in conversation && conversation.closed)) return null
  return { scope, threadId: id, side }
}

const typingExpiresMs = 5000

export const readChatTyping = createServerFn({ method: 'GET' })
  .validator(typingTarget)
  .handler(async ({ data }) => {
    const thread = await typingThread(data)
    if (!thread) return 0
    const [peer] = await getDb().select({ activeUntil: chatTyping.expiresAt }).from(chatTyping)
      .where(and(
        eq(chatTyping.scope, thread.scope),
        eq(chatTyping.threadId, thread.threadId),
        eq(chatTyping.side, thread.side === 'support' ? 'customer' : 'support'),
      ))
    return peer ? Math.max(0, peer.activeUntil.getTime() - Date.now()) : 0
  })

export const updateChatTyping = createServerFn({ method: 'POST' })
  .validator(typingTarget.safeExtend({ composerId: z.uuid(), active: z.boolean() }))
  .handler(async ({ data }) => {
    const thread = await typingThread(data)
    if (!thread) return
    const { composerId, active } = data
    const db = getDb()
    if (active) {
      const values = { composerId, expiresAt: new Date(Date.now() + typingExpiresMs) }
      await db.insert(chatTyping).values({ ...thread, ...values }).onConflictDoUpdate({
        target: [chatTyping.scope, chatTyping.threadId, chatTyping.side],
        set: values,
      })
    } else {
      await db.delete(chatTyping).where(and(
        eq(chatTyping.scope, thread.scope),
        eq(chatTyping.threadId, thread.threadId),
        eq(chatTyping.side, thread.side),
        eq(chatTyping.composerId, composerId),
      ))
    }
  })

async function markChatRead(
  conversationId: string,
  sender: 'agent' | 'visitor',
  through?: number,
  guestOnly = false,
) {
  const db = getDb()
  await db
    .update(chatMessages)
    .set({ readAt: sql`now()` })
    .where(
      and(
        eq(chatMessages.conversationId, conversationId),
        eq(chatMessages.sender, sender),
        through !== undefined ? lte(chatMessages.id, through) : undefined,
        isNull(chatMessages.readAt),
        isNull(chatMessages.removedAt),
        guestOnly
          ? exists(
              db.select({ id: chatConversations.id })
                .from(chatConversations)
                .where(and(eq(chatConversations.id, conversationId), isNull(chatConversations.userId))),
            )
          : undefined,
      ),
    )
  return { ok: true }
}

export const markVisitorChatRead = createServerFn({ method: 'POST' })
  .validator(readThrough.extend({ id: z.uuid().optional() }))
  .handler(async ({ data }) => {
    const user = await visitorChatUser()
    const conversation = await visitorConversation(user?.id)
    if (!conversation || (data.id && data.id !== conversation.id)) return { ok: true }
    return markChatRead(conversation.id, 'agent', data.through, conversation.guestOnly)
  })

export const sendVisitorChat = createServerFn({ method: 'POST' })
  .validator((data: FormData) => chatMessageInput.safeExtend({
    id: z.uuid().optional(),
    handoffId: z.uuid().optional(),
    avaTopic: z.string().trim().max(80).optional(),
  }).parse(readChatFields(data)))
  .handler(async ({ data }) => {
    const user = await visitorChatUser()
    if (data.file && !user) throw new Error('Sign in as a customer to share a file.')
    const token = visitorToken()
    const result = await getDb().transaction(async (tx) => {
      if (data.handoffId) {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('speedyessays:ava-handoff'), hashtext(${data.handoffId}))`)
        const [previous] = await tx.select({
          id: chatConversations.id,
          userId: chatConversations.userId,
          token: chatConversations.visitorToken,
        }).from(chatMessages)
          .innerJoin(chatConversations, eq(chatConversations.id, chatMessages.conversationId))
          .where(eq(chatMessages.avaHandoffId, data.handoffId))
        if (previous) {
          if (previous.userId ? previous.userId !== user?.id : previous.token !== token) {
            throw new Error('This question couldn’t be forwarded. Start a new support message.')
          }
          return { id: previous.id, guestToken: null }
        }
      }
      if (data.id) {
        const current = await visitorConversation(user?.id, tx)
        if (current?.id !== data.id || current.closed) throw new Error(chatEnded)
      }
      const conversation = user
        ? await openAccountConversation(tx, user, token)
        : await openGuestConversation(tx, token)
      if (data.id && conversation.id !== data.id) throw new Error(chatEnded)
      const [active] = await tx
        .update(chatConversations)
        .set({ lastMessageAt: new Date() })
        .where(and(
          eq(chatConversations.id, conversation.id),
          eq(chatConversations.closed, false),
          user ? eq(chatConversations.userId, user.id) : isNull(chatConversations.userId),
        ))
        .returning({ id: chatConversations.id })
      if (!active) throw new Error(chatEnded)

      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.conversationId, conversation.id),
            eq(chatMessages.sender, 'visitor'),
            gte(chatMessages.createdAt, new Date(Date.now() - 60_000)),
          ),
        )
      if (count >= 8)
        throw new Error('Please wait a minute before sending another message.')
      const attachment = user ? await saveChatAttachment(`website/${conversation.id}`, user.id, data) : {}
      await tx
        .insert(chatMessages)
        .values({
          conversationId: conversation.id,
          sender: 'visitor',
          body: data.body,
          avaHandoffId: data.handoffId,
          avaTopic: data.handoffId ? data.avaTopic : undefined,
          ...attachment,
        })
        .onConflictDoNothing({ target: chatMessages.attachmentKey })
      return {
        id: conversation.id,
        guestToken: 'visitorToken' in conversation ? conversation.visitorToken : null,
      }
    })
    if (typeof result.guestToken === 'string') {
      setCookie(supportChatCookie, result.guestToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 2592000,
      })
    }
    return { ok: true, id: result.id }
  })

export const openCustomerChat = createServerFn({ method: 'POST' })
  .middleware([requireAdmin])
  .validator(z.string().min(1).max(128))
  .handler(async ({ data }) => {
    const customer = await findCustomerAccount(data)
    if (!customer) throw new Error('Customer account not found.')
    return getDb().transaction((tx) =>
      openAccountConversation(
        tx,
        {
          id: customer.id,
          name: customer.accountName,
          email: customer.email,
        },
        null,
      ),
    )
  })

export const listSupportChats = createServerFn({ method: 'GET' })
  .middleware([requireAdmin])
  .validator(z.object({ focus: z.uuid().optional(), closed: z.boolean().optional() }).optional())
  .handler(async ({ data }) => {
    const rows = await getDb()
      .select({
        id: chatConversations.id,
        userId: chatConversations.userId,
        name: sql<
          string | null
        >`coalesce(${customerProfiles.displayName}, ${chatConversations.name})`,
        email: chatConversations.email,
        at: chatConversations.lastMessageAt,
        closed: chatConversations.closed,
        closedAt: chatConversations.closedAt,
        waitingFromAva: sql<boolean>`exists (
          select 1 from ${chatMessages} handoff
          where handoff.conversation_id = ${chatConversations}."id"
            and handoff.ava_handoff_id is not null and handoff.removed_at is null
            and not exists (
              select 1 from ${chatMessages} agent
              where agent.conversation_id = handoff.conversation_id
                and agent.sender = 'agent' and agent.id > handoff.id
            )
        )`,
        latest: sql<string | null>`(
          select coalesce(nullif(left(cm.body, 240), ''), cm.attachment_name) from ${chatMessages} cm where cm.conversation_id = ${chatConversations}."id"
          and cm.removed_at is null order by cm.id desc limit 1
        )`,
        sender: sql<string | null>`(
          select cm.sender from ${chatMessages} cm where cm.conversation_id = ${chatConversations}."id"
          and cm.removed_at is null order by cm.id desc limit 1
        )`,
        unread: sql<number>`(
          select count(*)::int from ${chatMessages} cm
          where cm.conversation_id = ${chatConversations}."id"
            and cm.sender = 'visitor' and cm.read_at is null and cm.removed_at is null
        )`,
      })
      .from(chatConversations)
      .leftJoin(
        customerProfiles,
        eq(customerProfiles.userId, chatConversations.userId),
      )
      .where(data?.closed === undefined && data?.focus
        ? sql`${chatConversations.closed} = false or ${chatConversations.id} = ${data.focus}::uuid`
        : eq(chatConversations.closed, data?.closed ?? false))
      .orderBy(
        ...(data?.focus
          ? [desc(sql`${chatConversations.id} = ${data.focus}::uuid`)]
          : []),
        data?.closed
          ? desc(sql`coalesce(${chatConversations.closedAt}, ${chatConversations.lastMessageAt})`)
          : desc(chatConversations.lastMessageAt),
        asc(chatConversations.id),
      )
      .limit(200)
    return rows.map(({ at, ...row }) => ({
      ...row,
      at: at.toISOString(),
      closedAt: closedTime({ ...row, lastMessageAt: at }),
    }))
  })

export const readSupportChat = createServerFn({ method: 'GET' })
  .middleware([requireAdmin])
  .validator(staffThread)
  .handler(({ data }) => messagesFor(data.id))

export const markSupportChatRead = createServerFn({ method: 'POST' })
  .middleware([requireAdmin])
  .validator(staffThread.extend(readThrough.partial().shape))
  .handler(({ data }) => markChatRead(data.id, 'visitor', data.through))

export const removeWebsiteReply = createServerFn({ method: 'POST' })
  .middleware([requireAdmin])
  .validator(staffThread.extend({ messageId: z.number().int().positive().max(2147483647) }))
  .handler(async ({ data, context }) => {
    await getDb().update(chatMessages)
      .set({ removedAt: new Date(), removedBy: context.user.id })
      .where(and(
        eq(chatMessages.conversationId, data.id),
        eq(chatMessages.id, data.messageId),
        eq(chatMessages.sender, 'agent'),
        isNull(chatMessages.removedAt),
      ))
    return { ok: true }
  })

function unreadOrders(customerId?: string) {
  return getDb()
    .select({ orderId: orders.id, customerId: orders.userId, unread: count() })
    .from(orderMessages)
    .innerJoin(orders, eq(orders.id, orderMessages.orderId))
    .where(and(
      isNull(orderMessages.readAt),
      isNull(orderMessages.removedAt),
      eq(orderMessages.sender, customerId ? 'support' : 'client'),
      customerId ? eq(orders.userId, customerId) : undefined,
    ))
    .groupBy(orders.id, orders.userId)
}

function inboxCounts(website: number, orders: { orderId: number; unread: number }[]) {
  return {
    website,
    orders: Object.fromEntries(orders.map((row) => [orderCode(row.orderId), row.unread])),
    ordersTotal: orders.reduce((total, row) => total + row.unread, 0),
  }
}

export const getCustomerInboxCounts = createServerFn({ method: 'GET' })
  .middleware([requireCustomer])
  .handler(async ({ context }) => {
    const conversation = await visitorConversation(context.user.id)
    const [website, orders, notifications] = await Promise.all([
      conversation && chatStillVisible(closedTime(conversation))
        ? getDb()
            .select({ unread: count() })
            .from(chatMessages)
            .innerJoin(chatConversations, eq(chatConversations.id, chatMessages.conversationId))
            .where(and(
              eq(chatMessages.conversationId, conversation.id),
              eq(chatMessages.sender, 'agent'),
              isNull(chatMessages.readAt),
              isNull(chatMessages.removedAt),
              conversation.guestOnly ? isNull(chatConversations.userId) : undefined,
            ))
        : [],
      unreadOrders(context.user.id),
      getDb().select({ unread: count() }).from(customerNotifications).where(and(
        eq(customerNotifications.userId, context.user.id),
        isNull(customerNotifications.readAt),
      )),
    ])
    return { ...inboxCounts(website[0]?.unread ?? 0, orders), notifications: notifications[0]?.unread ?? 0 }
  })

export const getStaffInboxCounts = createServerFn({ method: 'GET' })
  .middleware([requireAdmin])
  .handler(async () => {
    const db = getDb()
    const [website, orders, active, pending, writerOrders] = await Promise.all([
      db.select({ customerId: chatConversations.userId, unread: count() })
        .from(chatMessages)
        .innerJoin(chatConversations, eq(chatConversations.id, chatMessages.conversationId))
        .where(and(
          eq(chatConversations.closed, false),
          eq(chatMessages.sender, 'visitor'),
          isNull(chatMessages.readAt),
          isNull(chatMessages.removedAt),
        ))
        .groupBy(chatConversations.userId),
      unreadOrders(),
      db.select({ id: customerPresence.userId }).from(customerPresence).where(activeCustomer),
      db.select({ total: count() }).from(orderRequests).where(eq(orderRequests.status, 'pending')),
      db.select({
        orderId: writerAssignments.orderId,
        name: writerProfiles.name,
        deadline: writerAssignments.dueAt,
        unread: count(writerMessages.id),
      })
        .from(writerAssignments)
        .innerJoin(writerProfiles, eq(writerProfiles.userId, writerAssignments.writerId))
        .leftJoin(writerMessages, and(
          eq(writerMessages.assignmentId, writerAssignments.id),
          eq(writerMessages.channel, 'team'),
          eq(writerMessages.sender, 'writer'),
          isNull(writerMessages.readAt),
          isNull(writerMessages.removedAt),
        ))
        .where(isNull(writerAssignments.releasedAt))
        .groupBy(writerAssignments.orderId, writerProfiles.name, writerAssignments.dueAt),
    ])
    const customers = new Map<string, number>()
    for (const { customerId, unread } of [...website, ...orders]) {
      if (customerId) customers.set(customerId, (customers.get(customerId) ?? 0) + unread)
    }
    return {
      ...inboxCounts(website.reduce((total, row) => total + row.unread, 0), orders),
      customers: Object.fromEntries(customers),
      onlineCustomers: active.map(({ id }) => id),
      pendingRequests: pending[0]?.total ?? 0,
      writerOrders: Object.fromEntries(writerOrders.map(({ orderId, name, deadline, unread }) =>
        [orderCode(orderId), { name, deadline: deadline.toISOString(), unread }])),
      writerOrdersTotal: writerOrders.reduce((total, row) => total + row.unread, 0),
    }
  })

export const sendSupportChat = createServerFn({ method: 'POST' })
  .middleware([requireAdmin])
  .validator((data: FormData) =>
    chatMessageInput.safeExtend(staffThread.shape).parse(readChatFields(data)))
  .handler(async ({ context, data }) => {
    const { supportName } = context.user
    if (!supportName) throw new Error(supportNameRequired)
    await getDb().transaction(async (tx) => {
      const [conversation] = await tx
        .update(chatConversations)
        .set({ lastMessageAt: new Date() })
        .where(and(eq(chatConversations.id, data.id), eq(chatConversations.closed, false)))
        .returning({ id: chatConversations.id })
      if (!conversation) throw new Error(chatEnded)
      const attachment = await saveChatAttachment(`website/${conversation.id}`, context.user.id, data)
      await tx
        .insert(chatMessages)
        .values({
          conversationId: data.id,
          sender: 'agent',
          body: data.body,
          supportName,
          supportUserId: context.user.id,
          ...attachment,
        })
        .onConflictDoNothing({ target: chatMessages.attachmentKey })
    })
    return { ok: true }
  })
