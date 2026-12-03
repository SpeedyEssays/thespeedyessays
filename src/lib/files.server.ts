import { createHash } from 'node:crypto'
import { getStore } from '@netlify/blobs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { supabaseConfig, useSupabase } from './supabase-config'

function netlifyStore() {
  const connection = process.env.NETLIFY_DB_URL
  if (!connection) throw new Error('File storage is unavailable.')
  // A preview database has a separate blob namespace from production.
  const database = new URL(connection)
  const scope = createHash('sha256')
    .update(database.host + database.pathname)
    .digest('hex')
    .slice(0, 24)
  return getStore({ name: `order-files-${scope}`, consistency: 'strong' })
}

function storageClient() {
  const { url } = supabaseConfig()
  const key = process.env.SUPABASE_STORAGE_SECRET_KEY
  if (!key) throw new Error('Private file storage is not configured.')
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).storage
}

const customerBucket = 'customer-order-files'
const customerPrefix = `${customerBucket}/`

export function customerOrderFileKey(orderId: number, uploadId: string) {
  return `${customerPrefix}${orderId}/${uploadId}`
}

export function writerSubmissionTarget(assignmentId: string, fileId: string) {
  return { bucket: customerBucket, path: `writerswave/${assignmentId}/${fileId}` }
}

export function writerOrderFileKey(assignmentId: string, fileId: string) {
  return customerPrefix + writerSubmissionTarget(assignmentId, fileId).path
}

function privateObject(key: string, storage: SupabaseClient['storage'] = storageClient()) {
  const customerFile = key.startsWith(customerPrefix)
  return {
    bucket: storage.from(customerFile ? customerBucket : 'order-files'),
    path: customerFile ? key.slice(customerPrefix.length) : key,
  }
}

let customerBucketReady: Promise<void> | undefined

async function prepareCustomerBucket() {
  const storage = storageClient()
  const { data, error } = await storage.getBucket(customerBucket)
  if (data) {
    if (data.public) throw new Error('Private customer file storage is unavailable.')
    return
  }
  if (error && !/not found/i.test(error.message) && error.statusCode !== '404')
    throw new Error('Customer file storage is temporarily unavailable.')
  const creation = await storage.createBucket(customerBucket, { public: false })
  if (creation.error) {
    // Another request may have created the private bucket concurrently.
    const existing = await storage.getBucket(customerBucket)
    if (!existing.data || existing.data.public) throw new Error('Private customer file storage could not be prepared.')
  }
}

export async function customerFileUploadToken(key: string) {
  customerBucketReady ??= prepareCustomerBucket().catch((error) => {
    customerBucketReady = undefined
    throw error
  })
  await customerBucketReady
  const { bucket, path } = privateObject(key)
  const { data, error } = await bucket.createSignedUploadUrl(path, { upsert: false })
  if (error || !data) throw new Error('The upload could not start. Please try again.')
  return { bucket: customerBucket, path, token: data.token }
}

export async function storedOrderFileSize(key: string, storage?: SupabaseClient['storage']) {
  const { bucket, path } = privateObject(key, storage)
  const { data } = await bucket.info(path)
  return data?.size ?? data?.metadata?.size ?? null
}

async function getPrivateBlob(key: string) {
  const { bucket, path } = privateObject(key)
  const { data, error } = await bucket.download(path)
  if (error && !['404', 'NoSuchKey', 'not_found'].includes(error.statusCode ?? '')) {
    throw new Error('The file could not be read.')
  }
  return data
}

export async function writeOrderFile(key: string, bytes: ArrayBuffer) {
  if (!useSupabase) return (await netlifyStore().set(key, bytes, { onlyIfNew: true })).modified
  const { bucket, path } = privateObject(key)
  const { error } = await bucket.upload(path, bytes, {
    contentType: 'application/octet-stream',
    upsert: false,
  })
  if (!error) return true
  if (error.statusCode === '409' || ('error' in error && error.error === 'Duplicate')) return false
  throw new Error('The file could not be saved.')
}

export async function readOrderFile(key: string) {
  if (!useSupabase) return netlifyStore().get(key, { type: 'arrayBuffer' })
  return (await getPrivateBlob(key))?.arrayBuffer() ?? null
}

export async function streamOrderFile(key: string, storage?: SupabaseClient['storage']) {
  if (!useSupabase) return netlifyStore().get(key, { type: 'stream' })
  const { bucket, path } = privateObject(key, storage)
  const { data, error } = await bucket.download(path).asStream()
  if (error && !['404', 'NoSuchKey', 'not_found'].includes(error.statusCode ?? ''))
    throw new Error('The file could not be read.')
  return data
}

export async function storeImmutableFile(key: string, bytes: ArrayBuffer) {
  if (await writeOrderFile(key, bytes)) return
  const existing = await readOrderFile(key)
  if (!existing || !Buffer.from(existing).equals(Buffer.from(bytes)))
    throw new Error('This upload was already used for a different file. Select it again.')
}
