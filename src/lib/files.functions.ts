import { createHash } from 'node:crypto'
import { createServerFn } from '@tanstack/react-start'
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../../db'
import { orderFiles, orderMessages, orders, writerAssignments, writerFiles } from '../../db/schema'
import { requireAdmin, requireCustomer, requireUser } from './identity.functions'
import { customerFileUploadToken, customerOrderFileKey, storedOrderFileSize, storeImmutableFile } from './files.server'
import { checkOrderFile, fileKinds, fileRequiresApproval, MAX_FILE_BYTES, staffFileKinds, type FileKind } from './orders'
import { findAccessibleOrder } from './order-records'
import { isWriterReport } from './writers'

const previewInput = z.file().refine(
  (file) => file.type === 'application/pdf' && file.size > 5 && file.size <= MAX_FILE_BYTES,
  'Choose a PDF preview no larger than 4 MB.',
)

const uploadInput = z.object({
  code: z.string().max(20),
  uploadId: z.uuid(),
  kind: z.enum(fileKinds),
  file: z.file().refine(checkOrderFile, 'Choose a supported file up to 4 MB.'),
  preview: previewInput.optional(),
})

async function readPreview(file: File) {
  const bytes = await file.arrayBuffer()
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-')
    throw new Error('The preview could not be saved. Choose a valid PDF.')
  return bytes
}

function safeFileName(fileName: string) {
  return Array.from(fileName, (char) => char < ' ' || char.charCodeAt(0) === 127 ? '_' : char).join('')
}

async function recordOrderFile(
  orderId: number,
  user: { id: string; isAdmin: boolean },
  file: { kind: FileKind; uploadId: string; name: string; size: number; blobKey: string; previewBlobKey: string | null },
) {
  await getDb().transaction(async (tx) => {
    const [current] = await tx.select({
      status: orders.status, userId: orders.userId, placementFileIds: orders.placementFileIds,
    }).from(orders).where(eq(orders.id, orderId)).for('update')
    if (!current || (user.isAdmin ? current.status === 'cancelled' : current.userId !== user.id))
      throw new Error('This order is unavailable.')

    const { uploadId, ...metadata } = file
    const [attachment] = await tx.insert(orderFiles).values({
      ...metadata, orderId, contentType: 'application/octet-stream',
    }).onConflictDoNothing({ target: orderFiles.blobKey }).returning()
    if (!attachment) return

    await tx.update(orders).set({ filesRevision: sql`${orders.filesRevision} + 1` })
      .where(eq(orders.id, orderId))
    if (file.kind === 'brief' && !current.placementFileIds.includes(uploadId)) {
      await tx.insert(orderMessages).values({
        orderId, sender: 'client', fileUploaded: true,
        body: `A new file was added: ${file.name}`,
      })
    }
  })
}

const customerUploadInput = z.object({ code: z.string().max(20), uploadId: z.uuid() })

export const beginCustomerOrderFileUpload = createServerFn({ method: 'POST' })
  .middleware([requireCustomer])
  .validator(customerUploadInput)
  .handler(async ({ data, context }) => {
    const order = await findAccessibleOrder(data.code, context.user)
    if (!order) throw new Error('Order not found.')
    const key = customerOrderFileKey(order.id, data.uploadId)
    if (typeof await storedOrderFileSize(key) === 'number') return null
    return customerFileUploadToken(key)
  })

export const finishCustomerOrderFileUpload = createServerFn({ method: 'POST' })
  .middleware([requireCustomer])
  .validator(customerUploadInput.extend({ name: z.string().min(1).max(512), size: z.number().int().nonnegative() }))
  .handler(async ({ data, context }) => {
    const order = await findAccessibleOrder(data.code, context.user)
    if (!order) throw new Error('Order not found.')
    const blobKey = customerOrderFileKey(order.id, data.uploadId)
    if (await storedOrderFileSize(blobKey) !== data.size)
      throw new Error('The file upload could not be confirmed. Please try again.')
    await recordOrderFile(order.id, context.user, {
      kind: 'brief', uploadId: data.uploadId, name: safeFileName(data.name), size: data.size, blobKey, previewBlobKey: null,
    })
    return { ok: true }
  })

export const uploadOrderFile = createServerFn({ method: 'POST' })
  .middleware([requireUser])
  .validator((form: FormData) => uploadInput.parse(Object.fromEntries(form)))
  .handler(async ({ data, context }) => {
    const order = await findAccessibleOrder(data.code, context.user)
    if (!order) throw new Error('Order not found.')
    const staff = context.user.isAdmin
    if (staff && order.status === 'cancelled') throw new Error('This order was cancelled.')
    if (staff && data.kind === 'brief') throw new Error('Choose a staff delivery type.')
    if (!staff && data.kind !== 'brief') {
      throw new Error('Only staff can upload deliverables.')
    }
    if (data.kind === 'speaker-notes' && !/\.docx$/i.test(data.file.name)) {
      throw new Error('Upload speaker notes as a Word (.docx) document.')
    }
    const needsPreview = fileRequiresApproval(data.kind)
    if (needsPreview && !data.preview) {
      throw new Error('Prepare a watermarked PDF preview before uploading this file.')
    }
    const blobKey = `${order.id}/${data.kind}/${data.uploadId}`
    const previewBlobKey = needsPreview ? `${blobKey}.preview.pdf` : null
    const preview = previewBlobKey && data.preview ? await readPreview(data.preview) : null
    const bytes = await data.file.arrayBuffer()
    await storeImmutableFile(blobKey, bytes)
    if (previewBlobKey && preview) await storeImmutableFile(previewBlobKey, preview)
    await recordOrderFile(order.id, context.user, {
      kind: data.kind, uploadId: data.uploadId, name: safeFileName(data.file.name),
      size: data.file.size, blobKey, previewBlobKey,
    })
    return { ok: true }
  })

export const stageReviewedWriterFile = createServerFn({ method: 'POST' })
  .middleware([requireAdmin])
  .validator(z.object({ code: z.string().max(20), fileId: z.uuid() }))
  .handler(async ({ data, context }) => {
    const order = await findAccessibleOrder(data.code, context.user)
    if (!order || order.status === 'cancelled') throw new Error('This order is unavailable.')
    const db = getDb()
    const [source] = await db.select({ file: writerFiles }).from(writerFiles)
      .innerJoin(writerAssignments, eq(writerAssignments.id, writerFiles.assignmentId))
      .where(and(eq(writerFiles.id, data.fileId), eq(writerAssignments.orderId, order.id)))
    if (!source) throw new Error('Choose a submission from this order.')
    const file = source.file
    if (isWriterReport(file.kind)) throw new Error('Writer reports are available to Support in Private writer submissions.')
    const [existing] = await db.select({ removedAt: orderFiles.removedAt }).from(orderFiles)
      .where(eq(orderFiles.blobKey, file.blobKey))
    if (existing?.removedAt) throw new Error('This customer copy was removed. Upload a new copy to share it again.')
    await recordOrderFile(order.id, context.user, {
      kind: file.kind === 'draft' ? 'paper' : file.kind,
      uploadId: file.id,
      name: file.name,
      size: file.size,
      blobKey: file.blobKey,
      previewBlobKey: null,
    })
    return { ok: true }
  })

export const removeStaffFile = createServerFn({ method: 'POST' })
  .middleware([requireAdmin])
  .validator(z.object({ fileId: z.number().int().positive().max(2147483647) }))
  .handler(async ({ data, context }) => {
    await getDb().transaction(async (tx) => {
      const staffFile = and(eq(orderFiles.id, data.fileId), inArray(orderFiles.kind, staffFileKinds))
      const [file] = await tx.select({ orderId: orderFiles.orderId }).from(orderFiles).where(staffFile)
      if (!file) throw new Error('Staff file not found.')
      const [order] = await tx.select({ status: orders.status }).from(orders)
        .where(eq(orders.id, file.orderId)).for('update')
      if (!order) throw new Error('Order not found.')
      const [removed] = await tx.update(orderFiles)
        .set({ removedAt: new Date(), removedBy: context.user.id })
        .where(and(staffFile, isNull(orderFiles.removedAt)))
        .returning({ deliveredAt: orderFiles.deliveredAt, kind: orderFiles.kind })
      if (removed) {
        const changedDelivery = removed.deliveredAt && order.status === 'completed' && fileRequiresApproval(removed.kind)
        await tx.update(orders).set({
          filesRevision: sql`${orders.filesRevision} + 1`,
          ...(changedDelivery ? { deliveryVersion: sql`${orders.deliveryVersion} + 1` } : {}),
        })
          .where(eq(orders.id, file.orderId))
      }
    })
    return { ok: true }
  })

export const addOrderFilePreview = createServerFn({ method: 'POST' })
  .middleware([requireAdmin])
  .validator((form: FormData) => z.object({
    fileId: z.coerce.number().int().min(1).max(2147483647),
    preview: previewInput,
  }).parse(Object.fromEntries(form)))
  .handler(async ({ data }) => {
    const db = getDb()
    const [file] = await db.select().from(orderFiles)
      .where(and(eq(orderFiles.id, data.fileId), isNull(orderFiles.removedAt)))
    if (!file || !fileRequiresApproval(file.kind)) throw new Error('Final copy not found.')
    if (file.previewBlobKey) return { ok: true }
    const bytes = await readPreview(data.preview)
    const digest = createHash('sha256').update(Buffer.from(bytes)).digest('hex')
    const key = `${file.blobKey}.preview-${digest.slice(0, 24)}.pdf`
    await storeImmutableFile(key, bytes)
    await db.update(orderFiles).set({ previewBlobKey: key })
      .where(and(eq(orderFiles.id, file.id), isNull(orderFiles.previewBlobKey), isNull(orderFiles.removedAt)))
    return { ok: true }
  })
