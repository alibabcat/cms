// «الان وقتشه»: instructors (teachers and the supervising mentor), students and their
// testimonial videos. Input cleaning for the admin routes, and the shapes the public
// site is allowed to see: nothing unpublished, and never a student's consent record or
// a name the student did not agree to show.

export const INSTRUCTOR_TYPES = ['TEACHER', 'MENTOR']
export const CLASS_MODES = ['', 'in_person', 'online', 'hybrid']
export const STATUSES = ['DRAFT', 'APPROVED', 'PUBLISHED']
export const SUMMARY_MAX_WORDS = 100

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const str = (v) => (v == null ? '' : String(v).trim())
const int = (v, fallback = 0) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.trunc(Number(v)) : fallback)

/** A list field from the admin form: an array, or one item per line. Empty items dropped. */
export function toList(v) {
  const items = Array.isArray(v) ? v : String(v ?? '').split('\n')
  return items.map(str).filter(Boolean)
}

export function wordCount(text) {
  return str(text).split(/\s+/).filter(Boolean).length
}

/** ERP product ids, kept as strings so a numeric and a string id compare equal. */
function toIds(v) {
  return [...new Set(toList(v).map(String))]
}

/**
 * The instructor fields an admin may set, cleaned. `partial` (an update) keeps a field
 * the request leaves out. Returns { data } or { error } with a message for the form.
 */
export function cleanInstructor(body = {}, { partial = false } = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k)
  const want = (k) => !partial || has(k)
  const data = {}

  if (want('slug')) {
    const slug = str(body.slug).toLowerCase()
    if (!SLUG_RE.test(slug)) return { error: 'نامک فقط حروف انگلیسی کوچک، عدد و خط تیره باشد (مثلاً ali-rezaei)' }
    data.slug = slug
  }
  if (want('name')) {
    const name = str(body.name)
    if (!name) return { error: 'نام مدرس الزامی است' }
    data.name = name
  }
  if (want('type')) {
    const type = str(body.type || 'TEACHER').toUpperCase()
    if (!INSTRUCTOR_TYPES.includes(type)) return { error: 'نوع مدرس نامعتبر است' }
    data.type = type
  }
  if (want('classMode')) {
    const mode = str(body.classMode)
    if (!CLASS_MODES.includes(mode)) return { error: 'نوع برگزاری کلاس نامعتبر است' }
    data.classMode = mode
  }
  if (want('summary')) {
    const summary = str(body.summary)
    if (wordCount(summary) > SUMMARY_MAX_WORDS) return { error: `خلاصه رزومه حداکثر ${SUMMARY_MAX_WORDS} کلمه باشد` }
    data.summary = summary
  }
  for (const k of [
    'title', 'bio', 'journey', 'teachingStyle', 'marketExperience', 'teachingExperience',
    'portraitUrl', 'cutoutUrl', 'introVideoUrl', 'introVideoCover', 'introVideoCaptions',
    'scheduleText', 'metaTitle', 'metaDescription', 'ogImage',
  ]) {
    if (want(k)) data[k] = str(body[k])
  }
  for (const k of ['styleTraits', 'education', 'achievements']) {
    if (want(k)) data[k] = toList(body[k])
  }
  if (want('courseIds')) data.courseIds = toIds(body.courseIds)
  if (want('published')) data.published = body.published === true || body.published === 'true'
  if (want('sortOrder')) data.sortOrder = int(body.sortOrder)

  // A mentor supervises; they have no class of their own to choose.
  if (data.type === 'MENTOR') {
    data.scheduleText = ''
    data.classMode = ''
  }
  return { data }
}

export function cleanStudent(body = {}, { partial = false } = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k)
  const want = (k) => !partial || has(k)
  const data = {}
  if (want('name')) {
    const name = str(body.name)
    if (!name) return { error: 'نام دانشجو الزامی است' }
    data.name = name
  }
  if (want('status')) {
    const status = str(body.status || 'DRAFT').toUpperCase()
    if (!STATUSES.includes(status)) return { error: 'وضعیت نامعتبر است' }
    data.status = status
  }
  for (const k of ['photoUrl', 'courseLabel', 'attendedAt', 'consentNote']) {
    if (want(k)) data[k] = str(body[k])
  }
  if (want('showName')) data.showName = body.showName === true || body.showName === 'true'
  if (want('sortOrder')) data.sortOrder = int(body.sortOrder)
  return { data }
}

export function cleanVideo(body = {}, { partial = false } = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k)
  const want = (k) => !partial || has(k)
  const data = {}
  if (want('videoUrl')) {
    const url = str(body.videoUrl)
    if (!url) return { error: 'آدرس یا فایل ویدئو الزامی است' }
    data.videoUrl = url
  }
  if (want('status')) {
    const status = str(body.status || 'DRAFT').toUpperCase()
    if (!STATUSES.includes(status)) return { error: 'وضعیت نامعتبر است' }
    data.status = status
  }
  if (want('instructorId')) {
    const id = body.instructorId === '' || body.instructorId == null ? null : int(body.instructorId, NaN)
    if (Number.isNaN(id)) return { error: 'مدرس نامعتبر است' }
    data.instructorId = id
  }
  for (const k of ['title', 'description', 'coverUrl']) {
    if (want(k)) data[k] = str(body[k])
  }
  if (want('durationSec')) data.durationSec = body.durationSec === '' || body.durationSec == null ? null : Math.max(0, int(body.durationSec))
  if (want('featured')) data.featured = body.featured === true || body.featured === 'true'
  if (want('sortOrder')) data.sortOrder = int(body.sortOrder)
  return { data }
}

/** Featured first, then the admin's order, then oldest first. */
export function byDisplayOrder(a, b) {
  return (b.featured === true) - (a.featured === true) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.id ?? 0) - (b.id ?? 0)
}

/** A video as the public site sees it, or null when it (or its student) is not published. */
export function publicVideo(video) {
  if (!video || video.status !== 'PUBLISHED') return null
  const student = video.student
  if (!student || student.status !== 'PUBLISHED') return null
  return {
    id: video.id,
    title: video.title,
    description: video.description,
    videoUrl: video.videoUrl,
    coverUrl: video.coverUrl,
    durationSec: video.durationSec ?? null,
    featured: video.featured,
    instructorId: video.instructorId ?? null,
    student: {
      // Only with the student's consent; otherwise the card says «دانشجوی دوره».
      name: student.showName ? student.name : '',
      photoUrl: student.showName ? student.photoUrl : '',
      courseLabel: student.courseLabel,
      attendedAt: student.attendedAt,
    },
  }
}

export function publicVideos(videos = []) {
  return [...videos].sort(byDisplayOrder).map(publicVideo).filter(Boolean)
}

/** An instructor as the public site sees it; `videos` only when they were loaded. */
export function publicInstructor(row) {
  if (!row) return null
  const { createdAt, updatedAt, published, videos, ...rest } = row
  const out = { ...rest, courseIds: toIds(row.courseIds) }
  if (Array.isArray(videos)) out.videos = publicVideos(videos)
  return out
}

/** Whether an instructor row is shown on the course with this ERP product id. */
export function teachesCourse(row, courseId) {
  return toIds(row.courseIds).includes(String(courseId))
}
