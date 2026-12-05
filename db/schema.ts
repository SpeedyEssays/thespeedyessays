import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  bytea,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import type { Extras, OrderService, PriceAdjustment } from '../src/lib/pricing'
import type { OrderLanguage, OrderSoftware } from '../src/lib/order-requirements'
import type { NotificationKind } from '../src/lib/portal-notifications'
import type { OrderRequestKind, OrderRequestStatus } from '../src/lib/order-requests'
import type { WalletEntryKind } from '../src/lib/wallet'
import type { WriterFinanceKind, WriterPayoutStatus } from '../src/lib/writer-finance'
import type { WriterApplicationKind, WriterIdentityKind } from '../src/lib/writer-application'
import type { WriterSupportFileKind } from '../src/lib/writer-private-files'
import type { WriterVerificationEvidenceKind, WriterVerificationReason, WriterVerificationStatus } from '../src/lib/writer-verification'
import type { WriterChannel, WriterDecision, WriterFileKind, WriterPayoutMethod, WriterRejectionReason, WriterStatus, WriterTicketCategory, WriterTier } from '../src/lib/writers'

// Orders placed by signed-in clients. Price is recomputed on the server from
// src/lib/pricing.ts and stored in cents.
export const orders = pgTable(
  'orders',
  {
    id: serial().primaryKey(),
    userId: text('user_id').notNull(),
    clientEmail: text('client_email').notNull(),
    clientName: text('client_name'),
    submissionId: uuid('submission_id').unique(),
    placementFileIds: jsonb('placement_file_ids').$type<string[]>().notNull().default([]),
    paymentReference: text('payment_reference').unique(),
    paymentUrl: text('payment_url'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    deliveryVersion: integer('delivery_version').notNull().default(0),
    filesRevision: integer('files_revision').notNull().default(0),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    type: text().notNull(),
    service: text().$type<OrderService>().notNull().default('writing'),
    language: text().$type<OrderLanguage>(),
    software: text().$type<OrderSoftware>(),
    softwareDetails: text('software_details'),
    softwareFeeCents: integer('software_fee_cents').notNull().default(0),
    subject: text().notNull(),
    topic: text().notNull(),
    level: text().notNull(),
    style: text().notNull(),
    sources: integer().notNull().default(0),
    pages: integer().notNull(),
    wordCount: integer('word_count'),
    slideCount: integer('slide_count'),
    deadlineOption: text('deadline_option').notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    agreedDueAt: timestamp('agreed_due_at', { withTimezone: true }),
    detailsRevision: integer('details_revision').notNull().default(0),
    extras: jsonb().$type<Extras>().notNull().default({}),
    instructions: text().notNull().default(''),
    paymentMethod: text('payment_method').notNull(),
    priceCents: integer('price_cents').notNull(),
    refundedCents: integer('refunded_cents').notNull().default(0),
    priceAdjustment: jsonb('price_adjustment').$type<PriceAdjustment>(),
    status: text().notNull().default('awaiting-payment'),
    originalityScore: integer('originality_score'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('orders_user_id_idx').on(t.userId),
    check('orders_software_fee_valid', sql`${t.softwareFeeCents} >= 0`),
    check('orders_refund_valid', sql`${t.refundedCents} between 0 and ${t.priceCents}`),
  ],
)

export const orderFeedback = pgTable.withRLS(
  'order_feedback',
  {
    orderId: integer('order_id')
      .primaryKey()
      .references(() => orders.id, { onDelete: 'cascade' }),
    rating: integer().notNull(),
    comment: text().notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check('order_feedback_rating_valid', sql`${t.rating} between 0 and 5`),
    index('order_feedback_updated_idx').on(t.updatedAt.desc(), t.orderId.desc()),
  ],
)

export const customerNotifications = pgTable.withRLS(
  'customer_notifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text('user_id').notNull(),
    broadcastId: uuid('broadcast_id'),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    kind: text().$type<NotificationKind>().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    senderName: text('sender_name'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (t) => [
    check('customer_notifications_kind_valid', sql`${t.kind} in ('notice', 'offer', 'payment-reminder', 'price-offer', 'wallet-credit')`),
    index('customer_notifications_broadcast_idx').on(t.broadcastId).where(sql`${t.broadcastId} is not null`),
    index('customer_notifications_user_sent_idx').on(t.userId, t.createdAt.desc(), t.id.desc()),
    index('customer_notifications_unread_idx').on(t.userId).where(sql`${t.readAt} is null`),
    index('customer_notifications_order_idx').on(t.orderId),
  ],
)

export const discountCodes = pgTable.withRLS('discount_codes', {
  code: text().primaryKey(),
  percent: integer().notNull(),
  active: boolean().notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('discount_codes_percent_valid', sql`${t.percent} between 1 and 99`),
  check('discount_codes_format_valid', sql`${t.code} ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'`),
])

export const walletAccounts = pgTable.withRLS('wallet_accounts', {
  userId: text('user_id').primaryKey(),
  referralCode: uuid('referral_code').notNull().defaultRandom().unique(),
  referredBy: text('referred_by').references((): AnyPgColumn => walletAccounts.userId, { onDelete: 'set null' }),
  balanceCents: integer('balance_cents').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('wallet_balance_nonnegative', sql`${t.balanceCents} >= 0`),
  check('wallet_no_self_referral', sql`${t.userId} <> ${t.referredBy}`),
  index('wallet_accounts_referred_by_idx').on(t.referredBy),
])

export const walletEntries = pgTable.withRLS('wallet_entries', {
  id: uuid().primaryKey().defaultRandom(),
  eventKey: text('event_key').notNull().unique(),
  userId: text('user_id').notNull().references(() => walletAccounts.userId),
  kind: text().$type<WalletEntryKind>().notNull(),
  amountCents: integer('amount_cents').notNull(),
  description: text().notNull(),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('wallet_entries_sign_valid', sql`(${t.kind} in ('order-payment', 'order-tip') and ${t.amountCents} < 0) or
    (${t.kind} in ('referral-reward', 'staff-reward', 'top-up', 'order-refund') and ${t.amountCents} > 0)`),
  index('wallet_entries_user_created_idx').on(t.userId, t.createdAt.desc(), t.id),
])

export const walletTopUps = pgTable.withRLS('wallet_top_ups', {
  reference: text().primaryKey(),
  userId: text('user_id').notNull().references(() => walletAccounts.userId),
  amountCents: integer('amount_cents').notNull(),
  paymentUrl: text('payment_url'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('wallet_top_ups_positive', sql`${t.amountCents} > 0`),
  index('wallet_top_ups_user_pending_idx').on(t.userId, t.createdAt.desc()).where(sql`${t.paidAt} is null`),
])

export const orderTips = pgTable.withRLS('order_tips', {
  orderId: integer('order_id').primaryKey().references(() => orders.id, { onDelete: 'cascade' }),
  amountCents: integer('amount_cents').notNull(),
  method: text().$type<'wallet' | 'online'>().notNull(),
  reference: text().unique(),
  paymentUrl: text('payment_url'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('order_tips_positive', sql`${t.amountCents} > 0`),
  check('order_tips_payment_valid', sql`(${t.method} = 'wallet' and ${t.reference} is null and ${t.paidAt} is not null and ${t.paymentUrl} is null) or
    (${t.method} = 'online' and ${t.reference} is not null)`),
])

export const orderRequests = pgTable.withRLS('order_requests', {
  id: uuid().primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  kind: text().$type<OrderRequestKind>().notNull(),
  status: text().$type<OrderRequestStatus>().notNull().default('pending'),
  reason: text().notNull(),
  staffNote: text('staff_note'),
  reviewedBy: text('reviewed_by'),
  amountCents: integer('amount_cents'),
  providerRefundId: text('provider_refund_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
}, (t) => [
  check('order_requests_kind_valid', sql`${t.kind} in ('cancellation', 'refund')`),
  check('order_requests_status_valid', sql`${t.status} in ('pending', 'approved', 'declined')`),
  check('order_requests_amount_valid', sql`case when ${t.kind} = 'refund' and ${t.status} = 'approved'
    then ${t.amountCents} is not null and ${t.amountCents} > 0 else ${t.amountCents} is null end`),
  index('order_requests_order_created_idx').on(t.orderId, t.createdAt.desc()),
  index('order_requests_status_created_idx').on(t.status, t.createdAt.desc()),
  uniqueIndex('order_requests_one_pending').on(t.orderId, t.kind).where(sql`${t.status} = 'pending'`),
])

export const orderEditRequests = pgTable.withRLS('order_edit_requests', {
  id: uuid().primaryKey().defaultRandom(),
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  state: text().$type<'pending' | 'granted' | 'declined' | 'applied'>().notNull().default('pending'),
  note: text().notNull().default(''),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: text('reviewed_by'),
  appliedAt: timestamp('applied_at', { withTimezone: true }),
}, (t) => [
  check('order_edit_requests_state_valid', sql`${t.state} in ('pending','granted','declined','applied')`),
  index('order_edit_requests_order_requested_idx').on(t.orderId, t.requestedAt.desc()),
  uniqueIndex('order_edit_requests_one_open').on(t.orderId).where(sql`${t.state} in ('pending','granted')`),
])

export const googleWelcomeEmails = pgTable.withRLS('google_welcome_emails', {
  userId: text('user_id').primaryKey(),
  preexisting: boolean().notNull().default(false),
  processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
})

export const orderFiles = pgTable(
  'order_files',
  {
    id: serial().primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    kind: text().notNull(), // FileKind in src/lib/orders.ts
    name: text().notNull(),
    size: bigint({ mode: 'number' }).notNull(),
    contentType: text('content_type').notNull(),
    blobKey: text('blob_key').notNull().unique(),
    previewBlobKey: text('preview_blob_key'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    removedBy: text('removed_by'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('order_files_order_id_idx').on(t.orderId),
    check('order_files_release_after_delivery', sql`${t.releasedAt} is null or ${t.deliveredAt} is not null`),
  ],
)

// Per-order thread between the client and the support team.
const messageAttachment = () => ({
  attachmentKey: text('attachment_key').unique(),
  attachmentName: text('attachment_name'),
  attachmentSize: integer('attachment_size'),
})

export const orderMessages = pgTable(
  'order_messages',
  {
    id: serial().primaryKey(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    sender: text().notNull(), // 'client' | 'support'
    supportName: text('support_name'),
    supportUserId: text('support_user_id'),
    body: text().notNull(),
    ...messageAttachment(),
    fileUploaded: boolean('file_uploaded').notNull().default(false),
    readAt: timestamp('read_at', { withTimezone: true }),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    removedBy: text('removed_by'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('order_messages_order_id_idx').on(t.orderId),
    check('order_messages_attachment_valid', sql`(${t.attachmentKey} is null and ${t.attachmentName} is null and ${t.attachmentSize} is null) or
      (${t.attachmentKey} is not null and ${t.attachmentName} is not null and ${t.attachmentSize} is not null and ${t.attachmentSize} between 1 and 4194304)`),
    index('order_messages_unread_idx')
      .on(t.sender, t.orderId)
      .where(sql`${t.readAt} is null`),
  ],
)

// Site-wide live chat. Visitors are identified by a secret token kept in their
// browser; signed-in visitors are also linked to their account.
export const chatConversations = pgTable(
  'chat_conversations',
  {
    id: uuid().primaryKey().defaultRandom(),
    visitorToken: uuid('visitor_token').notNull().unique(),
    userId: text('user_id'),
    name: text(),
    email: text(),
    page: text(),
    closed: boolean().notNull().default(false),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('chat_conversations_user_id_last_message_at_idx').on(
      t.userId,
      t.lastMessageAt.desc(),
    ),
  ],
)

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: serial().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => chatConversations.id, { onDelete: 'cascade' }),
    sender: text().notNull(), // 'visitor' | 'agent'
    avaHandoffId: uuid('ava_handoff_id').unique(),
    avaTopic: text('ava_topic'),
    supportName: text('support_name'),
    supportUserId: text('support_user_id'),
    body: text().notNull(),
    ...messageAttachment(),
    readAt: timestamp('read_at', { withTimezone: true }),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    removedBy: text('removed_by'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('chat_messages_conversation_id_idx').on(t.conversationId),
    check('chat_messages_attachment_valid', sql`(${t.attachmentKey} is null and ${t.attachmentName} is null and ${t.attachmentSize} is null) or
      (${t.attachmentKey} is not null and ${t.attachmentName} is not null and ${t.attachmentSize} is not null and ${t.attachmentSize} between 1 and 4194304)`),
    index('chat_messages_unread_idx')
      .on(t.sender, t.conversationId)
      .where(sql`${t.readAt} is null`),
  ],
)

export const chatTyping = pgTable.withRLS(
  'chat_typing',
  {
    scope: text().notNull(),
    threadId: text('thread_id').notNull(),
    side: text().notNull(),
    composerId: uuid('composer_id').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.scope, t.threadId, t.side] }),
    check('chat_typing_scope_valid', sql`${t.scope} in ('order', 'website')`),
    check('chat_typing_side_valid', sql`${t.side} in ('customer', 'support')`),
  ],
)

// Account details maintained by staff for customer support.
export const customerProfiles = pgTable.withRLS('customer_profiles', {
  userId: text('user_id').primaryKey(),
  displayName: text('display_name'),
  supportNotes: text('support_notes').notNull().default(''),
  revision: integer().notNull().default(1),
  updatedBy: text('updated_by').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

// Visible-page activity is recorded by the portal server for staff use.
export const customerPresence = pgTable.withRLS('customer_presence', {
  userId: text('user_id').primaryKey(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
})

// Staff availability is reported only from authenticated staff portal pages.
export const staffPresence = pgTable.withRLS('staff_presence', {
  userId: text('user_id').primaryKey(),
  supportName: text('support_name').notNull(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
})

export const staffAvatars = pgTable.withRLS('staff_avatars', {
  userId: text('user_id').primaryKey(),
  id: uuid().notNull().unique(),
  jpeg: bytea().notNull(),
}, (t) => [
  check('staff_avatars_size_valid', sql`octet_length(${t.jpeg}) between 5 and 262144`),
])

export const writerProfiles = pgTable.withRLS('writer_profiles', {
  userId: text('user_id').primaryKey(),
  name: text().notNull(),
  status: text().$type<WriterStatus>().notNull().default('pending'),
  tier: text().$type<WriterTier>().notNull().default('beginner'),
  tierRevision: integer('tier_revision').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  phone: text(),
  phoneCountry: text('phone_country'),
  writerNumber: integer('writer_number').generatedAlwaysAsIdentity({ startWith: 40001 }).unique(),
  announcementsReadAt: timestamp('announcements_read_at', { withTimezone: true }),
}, (t) => [
  check('writer_profiles_status_valid', sql`${t.status} in ('pending','active','restricted','blocked')`),
  check('writer_profiles_tier_valid', sql`${t.tier} in ('beginner','intermediate','advanced','expert')`),
  check('writer_profiles_tier_revision_valid', sql`${t.tierRevision} >= 0`),
])

export const writerPresence = pgTable.withRLS('writer_presence', {
  writerId: text('writer_id').primaryKey().references(() => writerProfiles.userId, { onDelete: 'cascade' }),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
})

export const writerVerifications = pgTable.withRLS('writer_verifications', {
  id: uuid().defaultRandom().primaryKey(),
  writerId: text('writer_id').notNull().references(() => writerProfiles.userId, { onDelete: 'cascade' }),
  createdBy: text('created_by').notNull(),
  reason: text().$type<WriterVerificationReason>().notNull(),
  evidenceKind: text('evidence_kind').$type<WriterVerificationEvidenceKind>().notNull(),
  instructions: text().notNull(),
  status: text().$type<WriterVerificationStatus>().notNull().default('requested'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: text('reviewed_by'),
}, (t) => [
  uniqueIndex('writer_verifications_one_open').on(t.writerId).where(sql`${t.status} in ('requested', 'submitted')`),
  index('writer_verifications_history_idx').on(t.writerId, t.createdAt.desc()),
  index('writer_verifications_due_idx').on(t.dueAt).where(sql`${t.status} = 'requested'`),
  check('writer_verification_kind_valid', sql`${t.evidenceKind} in ('government-id', 'document', 'written')`),
  check('writer_verification_deadline_valid', sql`${t.dueAt} > ${t.createdAt}`),
  check('writer_verification_submitted_on_time', sql`${t.submittedAt} is null or (${t.submittedAt} >= ${t.createdAt} and ${t.submittedAt} < ${t.dueAt})`),
  check('writer_verification_state_valid', sql`
    (${t.status} = 'requested' and ${t.submittedAt} is null and ${t.reviewedAt} is null and ${t.reviewedBy} is null)
    or (${t.status} = 'submitted' and ${t.submittedAt} is not null and ${t.reviewedAt} is null and ${t.reviewedBy} is null)
    or (${t.status} in ('cleared', 'blocked') and ${t.reviewedAt} is not null and ${t.reviewedBy} is not null)
    or (${t.status} = 'expired' and ${t.submittedAt} is null and ${t.reviewedAt} is not null and ${t.reviewedBy} is null)
  `),
])

export const writerVerificationEvidence = pgTable.withRLS('writer_verification_evidence', {
  verificationId: uuid('verification_id').primaryKey().references(() => writerVerifications.id, { onDelete: 'cascade' }),
  note: text().notNull(),
  documentName: text('document_name'),
  document: bytea(),
  documentPath: text('document_path'),
}, (t) => [
  check('writer_verification_document_valid', sql`
    (${t.document} is null and ${t.documentPath} is null and ${t.documentName} is null)
    or (${t.documentName} is not null and (
      (${t.documentPath} is null and ${t.document} is not null and octet_length(${t.document}) between 5 and 5242880)
      or (${t.document} is null and ${t.documentPath} is not null and ${t.documentPath} like ${t.verificationId}::text || '/%')
    ))
  `),
])

export const writerAssessments = pgTable.withRLS('writer_assessments', {
  writerId: text('writer_id').primaryKey().references(() => writerProfiles.userId, { onDelete: 'cascade' }),
  invitedAt: timestamp('invited_at', { withTimezone: true }),
  quizStartedAt: timestamp('quiz_started_at', { withTimezone: true }),
  quizSubmittedAt: timestamp('quiz_submitted_at', { withTimezone: true }),
  score: integer(),
  essayPrompt: text('essay_prompt'),
  essayStartedAt: timestamp('essay_started_at', { withTimezone: true }),
  essay: text(),
  essaySubmittedAt: timestamp('essay_submitted_at', { withTimezone: true }),
  documentsSubmittedAt: timestamp('documents_submitted_at', { withTimezone: true }),
  declinedAt: timestamp('declined_at', { withTimezone: true }),
  approvalEmailQueuedAt: timestamp('approval_email_queued_at', { withTimezone: true }),
  decisionEmailSentAt: timestamp('decision_email_sent_at', { withTimezone: true }),
  decisionEmailNextAttemptAt: timestamp('decision_email_next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  decisionEmailLeaseId: uuid('decision_email_lease_id'),
  decisionEmailUncertainSince: timestamp('decision_email_uncertain_since', { withTimezone: true }),
  decisionEmailFailure: text('decision_email_failure'),
}, (t) => [
  index('writer_assessments_pending_decision_email_idx').on(t.decisionEmailNextAttemptAt, t.writerId).where(sql`
    coalesce(${t.essaySubmittedAt}, ${t.documentsSubmittedAt}) is not null
    and ${t.approvalEmailQueuedAt} is null and ${t.decisionEmailSentAt} is null
  `),
  check('writer_assessments_admission_path', sql`
    (${t.invitedAt} is null and ${t.quizStartedAt} is not null)
    or (${t.invitedAt} is not null and ${t.quizStartedAt} is null
      and ${t.quizSubmittedAt} is null and ${t.essayStartedAt} is null)
  `),
  check('writer_assessments_quiz_valid', sql`
    (${t.quizSubmittedAt} is null and ${t.score} is null)
    or (${t.quizSubmittedAt} is not null and ${t.score} is not null and ${t.score} between 0 and 20
      and ${t.quizSubmittedAt} >= ${t.quizStartedAt}
      and ${t.quizSubmittedAt} < ${t.quizStartedAt} + interval '10 minutes')
  `),
  check('writer_assessments_essay_start_valid', sql`
    (${t.essayStartedAt} is null and ${t.essayPrompt} is null)
    or (${t.essayStartedAt} is not null and ${t.essayPrompt} is not null
      and ${t.quizSubmittedAt} is not null and ${t.essayStartedAt} >= ${t.quizSubmittedAt})
  `),
  check('writer_assessments_essay_submission_valid', sql`
    (${t.essaySubmittedAt} is null and ${t.essay} is null)
    or (${t.essaySubmittedAt} is not null and ${t.essay} is not null
      and ${t.essayStartedAt} is not null and ${t.essaySubmittedAt} >= ${t.essayStartedAt}
      and ${t.essaySubmittedAt} < ${t.essayStartedAt} + interval '30 minutes')
  `),
  check('writer_assessments_review_valid', sql`
    (${t.declinedAt} is null or coalesce(${t.essaySubmittedAt}, ${t.documentsSubmittedAt}) is not null)
    and (${t.approvalEmailQueuedAt} is null or
      (coalesce(${t.essaySubmittedAt}, ${t.documentsSubmittedAt}) is not null and ${t.declinedAt} is null))
  `),
  check('writer_assessment_documents_ready', sql`
    ${t.documentsSubmittedAt} is null or
      (coalesce(${t.essaySubmittedAt}, ${t.invitedAt}) is not null
        and ${t.documentsSubmittedAt} >= coalesce(${t.essaySubmittedAt}, ${t.invitedAt}))
  `),
])

export const writerApplicationDocuments = pgTable.withRLS('writer_application_documents', {
  id: uuid().primaryKey(),
  writerId: text('writer_id').notNull().references(() => writerAssessments.writerId, { onDelete: 'cascade' }),
  kind: text().$type<WriterApplicationKind>().notNull(),
  identityKind: text('identity_kind').$type<WriterIdentityKind>(),
  name: text().notNull(),
  size: integer().notNull(),
}, (t) => [
  uniqueIndex('writer_application_documents_writer_kind').on(t.writerId, t.kind),
])

export const writerApplications = pgTable.withRLS('writer_applications', {
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  writerId: text('writer_id').notNull().references(() => writerProfiles.userId),
  appliedAt: timestamp('applied_at', { withTimezone: true }).notNull().defaultNow(),
  tierRevision: integer('tier_revision').notNull().default(0),
}, (t) => [
  primaryKey({ columns: [t.orderId, t.writerId] }),
  index('writer_applications_writer_idx').on(t.writerId, t.appliedAt.desc()),
  check('writer_applications_tier_revision_valid', sql`${t.tierRevision} >= 0`),
])

export const writerAssignments = pgTable.withRLS('writer_assignments', {
  id: uuid().defaultRandom().primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  writerId: text('writer_id').notNull().references(() => writerProfiles.userId),
  assignedBy: text('assigned_by').notNull(),
  feeCents: integer('fee_cents').notNull(),
  sharePercent: integer('share_percent').notNull().default(40),
  feeIncreaseCents: integer('fee_increase_cents').notNull().default(0),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  releasedAt: timestamp('released_at', { withTimezone: true }),
  decision: text().$type<WriterDecision>().notNull().default('accepted'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  rejectionReason: text('rejection_reason').$type<WriterRejectionReason>(),
  revisionStartedAt: timestamp('revision_started_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('writer_assignments_one_live').on(t.orderId).where(sql`${t.releasedAt} is null`),
  index('writer_assignments_by_writer').on(t.writerId, t.assignedAt.desc()),
  index('writer_assignments_open_deadline_idx').on(t.dueAt).where(sql`${t.releasedAt} is null and ${t.decision} = 'accepted'`),
  check('writer_assignments_fee_valid', sql`${t.feeCents} >= 0`),
  check('writer_assignments_share_percent_valid', sql`${t.sharePercent} in (40,45,50,55)`),
  check('writer_assignments_fee_increase_valid', sql`${t.feeIncreaseCents} >= 0`),
])

export const writerPriceIncreases = pgTable.withRLS('writer_price_increases', {
  id: uuid().defaultRandom().primaryKey(),
  requestId: uuid('request_id').notNull().unique(),
  assignmentId: uuid('assignment_id').notNull().references(() => writerAssignments.id, { onDelete: 'cascade' }),
  cents: integer().notNull(),
  correctedCents: integer('corrected_cents'),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
}, (t) => [
  index('writer_price_increases_assignment_idx').on(t.assignmentId),
  check('writer_price_increases_cents_check', sql`${t.cents} > 0`),
  check('writer_price_increases_corrected_cents_valid', sql`${t.correctedCents} >= 0`),
])

export const writerPriceCorrections = pgTable.withRLS('writer_price_corrections', {
  id: uuid().primaryKey(),
  increaseId: uuid('increase_id').notNull().references(() => writerPriceIncreases.id, { onDelete: 'cascade' }),
  previousCents: integer('previous_cents').notNull(),
  cents: integer().notNull(),
  correctedBy: text('corrected_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
}, (t) => [
  index('writer_price_corrections_increase_idx').on(t.increaseId),
  check('writer_price_corrections_previous_cents_check', sql`${t.previousCents} >= 0`),
  check('writer_price_corrections_amount_valid', sql`${t.cents} >= 0 and ${t.cents} <> ${t.previousCents}`),
])

export const supportOrderEmailThreads = pgTable.withRLS('support_order_email_threads', {
  id: uuid().defaultRandom().primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  senderThreadId: text('sender_thread_id').notNull(),
  recipient: text().notNull(),
  subject: text().notNull(),
  lastSentAt: timestamp('last_sent_at', { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
}, (t) => [
  uniqueIndex('support_order_email_threads_conversation_key').on(t.orderId, t.senderThreadId, t.recipient),
  index('support_order_email_threads_activity_idx').on(t.lastSentAt.desc(), t.id.desc()),
])

export const writerFiles = pgTable.withRLS('writer_files', {
  id: uuid().primaryKey(),
  assignmentId: uuid('assignment_id').notNull().references(() => writerAssignments.id, { onDelete: 'cascade' }),
  kind: text().$type<WriterFileKind>().notNull(),
  name: text().notNull(),
  size: bigint({ mode: 'number' }).notNull(),
  blobKey: text('blob_key').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('writer_files_assignment_idx').on(t.assignmentId, t.createdAt.desc()),
  check('writer_files_kind_valid', sql`${t.kind} in ('draft','final','material','inspection','originality')`),
  check('writer_files_size_valid', sql`${t.size} > 0`),
])

export const writerSupportFiles = pgTable.withRLS('writer_support_files', {
  id: uuid().primaryKey(),
  assignmentId: uuid('assignment_id').notNull().references(() => writerAssignments.id, { onDelete: 'cascade' }),
  kind: text().$type<WriterSupportFileKind>().notNull(),
  name: text().notNull(),
  size: integer().notNull(),
  uploadedBy: text('uploaded_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('writer_support_files_assignment_idx').on(t.assignmentId, t.createdAt.desc()),
  check('writer_support_files_kind_check', sql`${t.kind} in ('inspection', 'originality', 'grammar', 'other')`),
  check('writer_support_files_name_check', sql`char_length(${t.name}) between 1 and 200`),
  check('writer_support_files_size_check', sql`${t.size} between 1 and 20971520`),
])

export const writerExtensions = pgTable.withRLS('writer_extensions', {
  id: uuid().defaultRandom().primaryKey(),
  assignmentId: uuid('assignment_id').notNull().references(() => writerAssignments.id, { onDelete: 'cascade' }),
  draftId: uuid('draft_id').notNull().references(() => writerFiles.id, { onDelete: 'cascade' }),
  requestedDueAt: timestamp('requested_due_at', { withTimezone: true }).notNull(),
  grantedDueAt: timestamp('granted_due_at', { withTimezone: true }),
  reason: text().notNull(),
  status: text().$type<'pending' | 'approved' | 'declined'>().notNull().default('pending'),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: text('reviewed_by'),
}, (t) => [
  uniqueIndex('writer_extensions_one_pending').on(t.assignmentId).where(sql`${t.status} = 'pending'`),
  index('writer_extensions_assignment_idx').on(t.assignmentId, t.requestedAt.desc()),
  check('writer_extensions_status_valid', sql`${t.status} in ('pending','approved','declined')`),
])

export const writerBlockNotices = pgTable.withRLS('writer_block_notices', {
  writerId: text('writer_id').primaryKey().references(() => writerProfiles.userId, { onDelete: 'cascade' }),
  id: uuid().notNull().defaultRandom(),
  reason: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decisionEmailSentAt: timestamp('decision_email_sent_at', { withTimezone: true }),
  decisionEmailNextAttemptAt: timestamp('decision_email_next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  decisionEmailLeaseId: uuid('decision_email_lease_id'),
  decisionEmailUncertainSince: timestamp('decision_email_uncertain_since', { withTimezone: true }),
  decisionEmailFailure: text('decision_email_failure'),
}, (t) => [
  index('writer_block_notices_pending_idx').on(t.decisionEmailNextAttemptAt, t.writerId).where(sql`${t.decisionEmailSentAt} is null`),
  check('writer_block_notices_reason_check', sql`char_length(btrim(${t.reason})) between 1 and 500`),
])

export const writerMessages = pgTable.withRLS('writer_messages', {
  id: serial().primaryKey(),
  assignmentId: uuid('assignment_id').notNull().references(() => writerAssignments.id, { onDelete: 'cascade' }),
  channel: text().$type<WriterChannel>().notNull(),
  sender: text().$type<'writer' | 'staff' | 'client'>().notNull(),
  body: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp('read_at', { withTimezone: true }),
  supportName: text('support_name'),
  attachmentId: uuid('attachment_id').unique(),
  attachmentName: text('attachment_name'),
  attachmentSize: integer('attachment_size'),
  removedAt: timestamp('removed_at', { withTimezone: true }),
  removedBy: text('removed_by'),
  replyRequired: boolean('reply_required').notNull().default(false),
  deliveryVersion: integer('delivery_version'),
  overdueDeadlineAt: timestamp('overdue_deadline_at', { withTimezone: true }),
  assignmentNotice: boolean('assignment_notice').notNull().default(false),
}, (t) => [
  uniqueIndex('writer_messages_delivery_once').on(t.assignmentId, t.deliveryVersion).where(sql`${t.deliveryVersion} is not null`),
  uniqueIndex('writer_messages_assignment_notice_once').on(t.assignmentId).where(sql`${t.assignmentNotice}`),
  uniqueIndex('writer_messages_overdue_once').on(t.assignmentId, t.overdueDeadlineAt).where(sql`${t.overdueDeadlineAt} is not null`),
  index('writer_messages_thread_idx').on(t.assignmentId, t.channel, t.id),
  check('writer_messages_channel_valid', sql`(${t.channel} = 'team' and ${t.sender} in ('staff','writer')) or (${t.channel} = 'client' and ${t.sender} in ('client','writer'))`),
])

export const writerPayoutAccounts = pgTable.withRLS('writer_payout_accounts', {
  writerId: text('writer_id').primaryKey().references(() => writerProfiles.userId, { onDelete: 'cascade' }),
  method: text().$type<WriterPayoutMethod>().notNull(),
  email: text().notNull(),
  revision: integer().notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  reviewedBy: text('reviewed_by'),
}, (t) => [
  check('writer_payout_accounts_method_check', sql`${t.method} in ('payoneer', 'paypal', 'skrill')`),
])

export const writerAnnouncements = pgTable.withRLS('writer_announcements', {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  body: text().notNull(),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp('removed_at', { withTimezone: true }),
  removedBy: text('removed_by'),
})

export const writerSupportTickets = pgTable.withRLS('writer_support_tickets', {
  id: uuid().defaultRandom().primaryKey(),
  writerId: text('writer_id').notNull().references(() => writerProfiles.userId, { onDelete: 'cascade' }),
  category: text().$type<WriterTicketCategory>().notNull(),
  subject: text().notNull(),
  status: text().$type<'open' | 'resolved'>().notNull().default('open'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check('writer_support_tickets_category_check', sql`${t.category} in ('payout','order','account','other','application-review','account-verification','writer-manager')`),
  uniqueIndex('writer_support_manager_one_thread').on(t.writerId).where(sql`${t.category} = 'writer-manager'`),
])

export const writerTicketMessages = pgTable.withRLS('writer_ticket_messages', {
  id: serial().primaryKey(),
  ticketId: uuid('ticket_id').notNull().references(() => writerSupportTickets.id, { onDelete: 'cascade' }),
  sender: text().$type<'writer' | 'staff'>().notNull(),
  body: text().notNull(),
  supportName: text('support_name'),
  attachmentId: uuid('attachment_id').unique(),
  attachmentName: text('attachment_name'),
  attachmentSize: integer('attachment_size'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp('read_at', { withTimezone: true }),
  removedAt: timestamp('removed_at', { withTimezone: true }),
  removedBy: text('removed_by'),
})

export const writerPayoutRequests = pgTable.withRLS('writer_payout_requests', {
  id: uuid().primaryKey(),
  writerId: text('writer_id').notNull().references(() => writerProfiles.userId),
  amountCents: integer('amount_cents').notNull(),
  openingCents: bigint('opening_cents', { mode: 'number' }).notNull(),
  remainingCents: bigint('remaining_cents', { mode: 'number' }).notNull(),
  method: text().$type<WriterPayoutMethod>().notNull(),
  email: text().notNull(),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  expectedOn: date('expected_on', { mode: 'string' }).notNull(),
  status: text().$type<WriterPayoutStatus>().notNull().default('requested'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: text('reviewed_by'),
  resolution: text(),
}, (t) => [
  check('writer_payout_requests_method_check', sql`${t.method} in ('payoneer', 'paypal', 'skrill')`),
])

export const writerFinanceEntries = pgTable.withRLS('writer_finance_entries', {
  id: uuid().defaultRandom().primaryKey(),
  writerId: text('writer_id').notNull().references(() => writerProfiles.userId),
  orderId: integer('order_id').notNull(),
  assignmentId: uuid('assignment_id').notNull(),
  kind: text().$type<WriterFinanceKind>().notNull(),
  cents: integer().notNull(),
  reason: text().notNull(),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  statementId: uuid('statement_id').references(() => writerPayoutRequests.id),
  reversesId: uuid('reverses_id').unique().references((): AnyPgColumn => writerFinanceEntries.id),
}, (t) => [
  uniqueIndex('writer_finance_order_tip_idx').on(t.orderId).where(sql`${t.kind} = 'tip'`),
])

export const writerFinanceUpdates = pgTable.withRLS('writer_finance_updates', {
  id: uuid().defaultRandom().primaryKey(),
  writerId: text('writer_id').notNull().unique().references(() => writerProfiles.userId, { onDelete: 'cascade' }),
  revision: bigint({ mode: 'number' }).notNull().default(1),
})
