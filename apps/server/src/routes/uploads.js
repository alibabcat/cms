import { Router } from 'express'
import multer from 'multer'
import path from 'path'
import fs from 'fs/promises'
import { mkdirSync } from 'fs'
import { fileURLToPath } from 'url'
import { authRequired, allow } from '../middleware/auth.js'
import { storeUploadedFile, uploadFolder } from '../lib/storage.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const uploadDir = path.join(__dirname, '..', '..', 'uploads')

/** Each kind of file in its own folder (lib/storage.js uploadFolder), on disk and in the bucket alike. */
function folderFor(file, cb) {
  const dir = path.join(uploadDir, uploadFolder(path.extname(file.originalname)))
  try {
    mkdirSync(dir, { recursive: true })
    cb(null, dir)
  } catch (e) {
    cb(e)
  }
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => folderFor(file, cb),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || ''
    const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${ext}`
    cb(null, name)
  },
})

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true)
    else cb(new Error('فقط فایل تصویری مجاز است'))
  },
})

// Instructor intro videos, student testimonials and their captions (.vtt). The type is
// decided by the extension and then confirmed from the file's first bytes, since the
// browser's MIME type is whatever the client says. The website's proxy passes at most
// `proxyClientMaxBodySize` (next.config.mjs), so keep the two limits together.
export const VIDEO_MAX_BYTES = 150 * 1024 * 1024
const MEDIA_EXT = ['.mp4', '.webm', '.vtt']

const mediaStorage = multer.diskStorage({
  destination: (req, file, cb) => folderFor(file, cb),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    cb(null, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${ext}`)
  },
})

const mediaUpload = multer({
  storage: mediaStorage,
  limits: { fileSize: VIDEO_MAX_BYTES },
  fileFilter: (req, file, cb) => {
    if (MEDIA_EXT.includes(path.extname(file.originalname).toLowerCase())) cb(null, true)
    else cb(new Error('فقط ویدئوی mp4 یا webm و زیرنویس vtt مجاز است'))
  },
})

/** Whether the first bytes match the extension: mp4 `ftyp` box, WebM EBML header, WEBVTT text. */
export function mediaMatches(ext, head) {
  if (ext === '.mp4') return head.length >= 8 && head.toString('latin1', 4, 8) === 'ftyp'
  if (ext === '.webm') return head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3
  if (ext === '.vtt') return head.toString('utf8').replace(/^﻿/, '').startsWith('WEBVTT')
  return false
}

async function readHead(file, n = 16) {
  const fh = await fs.open(file, 'r')
  try {
    const buf = Buffer.alloc(n)
    const { bytesRead } = await fh.read(buf, 0, n, 0)
    return buf.subarray(0, bytesRead)
  } finally {
    await fh.close()
  }
}

const router = Router()
/**
 * Hand a received file to the bucket when one is configured (lib/storage.js); the URL
 * is /uploads/<name> either way. A failed store removes the file and says so, rather
 * than leaving it only on this container's disk.
 */
const storedName = (file) => `${path.basename(file.destination)}/${file.filename}`

async function finish(req, res) {
  try {
    await storeUploadedFile(req.file, storedName(req.file))
  } catch (e) {
    console.error('[uploads] storing in the bucket failed:', e?.name || e?.message)
    await fs.unlink(req.file.path).catch(() => {})
    return res.status(502).json({ message: 'ذخیره فایل در فضای ذخیره‌سازی ناموفق بود؛ دوباره تلاش کنید' })
  }
  res.json({ url: `/uploads/${storedName(req.file)}` })
}

router.post('/', authRequired, allow('articles', 'instructors', 'students'), upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'فایلی ارسال نشد' })
  return finish(req, res)
})

router.post('/media', authRequired, allow('articles', 'instructors', 'students'), mediaUpload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'فایلی ارسال نشد' })
  const ext = path.extname(req.file.filename).toLowerCase()
  if (!mediaMatches(ext, await readHead(req.file.path))) {
    await fs.unlink(req.file.path).catch(() => {})
    return res.status(400).json({ message: 'محتوای فایل با نوع آن همخوانی ندارد' })
  }
  return finish(req, res)
})

export default router
