import fs from 'fs'
import { S3Client, PutObjectCommand, GetObjectCommand, HeadBucketCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'

// Where uploaded images and videos are kept. With S3_ENDPOINT and S3_BUCKET set, in an
// S3-compatible store (the self-hosted s2 server, MinIO, ...); otherwise on this
// server's disk, as before. Either way a file is addressed as /uploads/<name>: the
// server reads it from disk first and then from the bucket (index.js), so files
// uploaded before the switch keep working and the bucket's credentials never reach
// the browser (s2 has no public-read mode, so a bucket URL could not go in an <img>).

const env = (k) => (process.env[k] || '').trim()

export const S3 = {
  endpoint: env('S3_ENDPOINT'),
  region: env('S3_REGION') || 'us-east-1',
  bucket: env('S3_BUCKET'),
  accessKeyId: env('S3_ACCESS_KEY'),
  secretAccessKey: env('S3_SECRET_KEY'),
  // Object keys are `${prefix}${name}`, so one bucket can serve several apps.
  prefix: env('S3_PREFIX').replace(/^\/+/, ''),
  // s2 and MinIO address buckets by path (http://host:9000/<bucket>/<key>) unless
  // their host names are configured for each bucket.
  forcePathStyle: env('S3_FORCE_PATH_STYLE') !== 'false',
}

export const s3Enabled = () => Boolean(S3.endpoint && S3.bucket)

let client = null
export function s3Client() {
  if (!client) {
    client = new S3Client({
      endpoint: S3.endpoint,
      region: S3.region,
      forcePathStyle: S3.forcePathStyle,
      credentials: S3.accessKeyId ? { accessKeyId: S3.accessKeyId, secretAccessKey: S3.secretAccessKey } : undefined,
      // Recent SDKs add CRC32 checksums to every request by default; a small
      // S3-compatible server may not accept them, and the protocol only needs them
      // where an operation requires one.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    })
  }
  return client
}

/** The folder a new upload goes in, from its extension: images, videos or captions. */
export function uploadFolder(ext) {
  const e = String(ext).toLowerCase()
  if (e === '.mp4' || e === '.webm') return 'videos'
  if (e === '.vtt') return 'captions'
  return 'images'
}
export const UPLOAD_FOLDERS = ['images', 'videos', 'captions']

/**
 * Only names like the ones uploads.js generates: a plain file name, optionally inside
 * one of UPLOAD_FOLDERS (files from before the folders sit at the top). No traversal.
 */
export function isStoredName(name) {
  const parts = String(name).split('/')
  if (parts.length > 2 || (parts.length === 2 && !UPLOAD_FOLDERS.includes(parts[0]))) return false
  const file = parts[parts.length - 1]
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/.test(file) && !file.includes('..')
}

export const objectKey = (name) => `${S3.prefix}${name}`

/** Move a file multer wrote to disk into the bucket under `name` (folder/file), then remove the local copy. */
export async function storeUploadedFile(file, name = file.filename) {
  if (!s3Enabled()) return
  const { size } = await fs.promises.stat(file.path)
  await s3Client().send(
    new PutObjectCommand({
      Bucket: S3.bucket,
      Key: objectKey(name),
      Body: fs.createReadStream(file.path),
      ContentLength: size,
      ContentType: file.mimetype || 'application/octet-stream',
    }),
  )
  await fs.promises.unlink(file.path).catch(() => {})
}

/**
 * Express handler for /uploads/<name> after the disk was tried: stream it from the
 * bucket, passing a Range on so video can seek. Names are unique per upload, so the
 * answer can be cached for good.
 */
export async function serveFromBucket(req, res, next) {
  if (!s3Enabled() || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
  const name = decodeURIComponent(req.path.replace(/^\/+/, ''))
  if (!isStoredName(name)) return next()
  try {
    const out = await s3Client().send(
      new GetObjectCommand({ Bucket: S3.bucket, Key: objectKey(name), Range: req.headers.range || undefined }),
    )
    res.status(out.ContentRange ? 206 : 200)
    if (out.ContentType) res.setHeader('Content-Type', out.ContentType)
    if (out.ContentLength != null) res.setHeader('Content-Length', String(out.ContentLength))
    if (out.ContentRange) res.setHeader('Content-Range', out.ContentRange)
    if (out.ETag) res.setHeader('ETag', out.ETag)
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    if (req.method === 'HEAD') {
      out.Body?.destroy?.()
      return res.end()
    }
    out.Body.on('error', (e) => res.destroy(e))
    req.on('close', () => out.Body.destroy?.())
    out.Body.pipe(res)
  } catch (e) {
    const status = e?.$metadata?.httpStatusCode
    if (status === 404 || e?.name === 'NoSuchKey') return next()
    if (status === 416) return res.status(416).end()
    console.error('[storage] read failed:', name, e?.name || e?.message)
    res.status(502).json({ message: 'فایل در حال حاضر در دسترس نیست' })
  }
}

/** What the admin settings page shows: the bucket settings, never the secret key. */
export function storageSummary() {
  const key = S3.accessKeyId
  return {
    enabled: s3Enabled(),
    endpoint: S3.endpoint,
    region: S3.region,
    bucket: S3.bucket,
    prefix: S3.prefix,
    forcePathStyle: S3.forcePathStyle,
    accessKey: key ? `${key.slice(0, 3)}…${key.length > 6 ? key.slice(-2) : ''}` : '',
    hasSecret: Boolean(S3.secretAccessKey),
  }
}

/** A readable reason for a failed step, from the SDK's error. */
function describe(e) {
  const status = e?.$metadata?.httpStatusCode
  const name = e?.Code || e?.name || 'Error'
  const message = e?.message && e.message !== name && !/^Unknown/.test(e.message) ? e.message : ''
  return [status ? `HTTP ${status}` : '', /^Unknown/.test(name) ? '' : name, message].filter(Boolean).join(' · ')
}

/**
 * The likely cause in plain words. HEAD answers carry no body, so a bad key or a
 * missing bucket arrives as a bare status code.
 */
function hintFor(e) {
  const status = e?.$metadata?.httpStatusCode
  const code = e?.code || e?.cause?.code || ''
  if (status === 403 || status === 401) return 'کلید دسترسی یا کلید مخفی (S3_ACCESS_KEY / S3_SECRET_KEY) اشتباه است یا به این باکت دسترسی ندارد.'
  if (status === 404) return 'باکتی با این نام (S3_BUCKET) روی سرور وجود ندارد.'
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET/.test(`${code} ${e?.message}`) || e?.name === 'TimeoutError')
    return 'سرور S3 در دسترس نیست؛ آدرس S3_ENDPOINT و روشن بودن سرویس را بررسی کنید.'
  return ''
}

/**
 * Check the bucket from the admin settings page: reach it, write a small object, read
 * it back and delete it. Every step is reported, so a failure says which part broke
 * (address, credentials, bucket name, write rights). The object's name starts with
 * "_", which isStoredName refuses, so it can never be served under /uploads.
 */
export async function testBucket() {
  if (!s3Enabled()) return { ok: false, steps: [], error: 'S3_ENDPOINT و S3_BUCKET تنظیم نشده‌اند؛ فایل‌ها روی دیسک سرور ذخیره می‌شوند.' }
  const key = objectKey(`_s3-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.txt`)
  const body = `kiawosch storage test ${new Date().toISOString()}`
  const steps = []
  const step = async (id, label, fn) => {
    const started = Date.now()
    try {
      const detail = await fn()
      steps.push({ id, label, ok: true, ms: Date.now() - started, detail: detail || '' })
      return true
    } catch (e) {
      steps.push({ id, label, ok: false, ms: Date.now() - started, detail: describe(e), hint: hintFor(e) })
      return false
    }
  }
  const s3 = s3Client()
  const reached = await step('bucket', 'دسترسی به باکت', () => s3.send(new HeadBucketCommand({ Bucket: S3.bucket })).then(() => ''))
  const written =
    reached &&
    (await step('write', 'نوشتن فایل آزمایشی', () =>
      s3.send(new PutObjectCommand({ Bucket: S3.bucket, Key: key, Body: body, ContentType: 'text/plain' })).then(() => key),
    ))
  if (written) {
    await step('read', 'خواندن فایل آزمایشی', async () => {
      const out = await s3.send(new GetObjectCommand({ Bucket: S3.bucket, Key: key }))
      const text = await out.Body.transformToString()
      if (text !== body) throw new Error('محتوای خوانده‌شده با فایل نوشته‌شده یکی نیست')
      return `${Buffer.byteLength(text)} بایت`
    })
    await step('delete', 'حذف فایل آزمایشی', () => s3.send(new DeleteObjectCommand({ Bucket: S3.bucket, Key: key })).then(() => ''))
  }
  return { ok: steps.length === 4 && steps.every((s) => s.ok), steps }
}
