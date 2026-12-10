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

/** Qualities a video may be offered in, best first. */
export const QUALITIES = ['2160p', '1440p', '1080p', '720p', '480p', '360p', '240p']
const MAX_SOURCES = QUALITIES.length
const MAX_SAMPLES = 6
const MAX_GALLERY = 24

const rows = (v) => (Array.isArray(v) ? v : [])

/**
 * A video's other resolutions: [{ quality, url }], one per quality, best first. Rows
 * without a URL are dropped (an empty row left in the form); an unknown quality is an
 * error. Returns { value } or { error }.
 */
export function toSources(v) {
  const seen = new Map()
  for (const row of rows(v)) {
    const url = str(row?.url)
    if (!url) continue
    const quality = str(row?.quality).toLowerCase()
    if (!QUALITIES.includes(quality)) return { error: `کیفیت ویدئو نامعتبر است: «${quality || '—'}»` }
    if (seen.has(quality)) return { error: `کیفیت ${quality} دو بار وارد شده است` }
    seen.set(quality, { quality, url })
  }
  const value = [...seen.values()].sort((a, b) => QUALITIES.indexOf(a.quality) - QUALITIES.indexOf(b.quality))
  return { value: value.slice(0, MAX_SOURCES) }
}

/** «نمونه تدریس» videos: [{ title, videoUrl, coverUrl, sources }]; rows without a video are dropped. */
export function toSamples(v) {
  const value = []
  for (const row of rows(v)) {
    const videoUrl = str(row?.videoUrl)
    if (!videoUrl) continue
    const sources = toSources(row.sources)
    if (sources.error) return sources
    value.push({ title: str(row.title), videoUrl, coverUrl: str(row.coverUrl), sources: sources.value })
  }
  if (value.length > MAX_SAMPLES) return { error: `حداکثر ${MAX_SAMPLES} ویدئوی نمونه تدریس` }
  return { value }
}

/** Gallery images: [{ url, caption }]; rows without an image are dropped. */
export function toGallery(v) {
  const value = rows(v).map((row) => ({ url: str(row?.url), caption: str(row?.caption) })).filter((r) => r.url)
  if (value.length > MAX_GALLERY) return { error: `حداکثر ${MAX_GALLERY} تصویر در گالری` }
  return { value }
}

/** Questions and answers: [{ q, a }]; a row without both is dropped. */
const MAX_FAQS = 20
export function toFaqs(v) {
  const value = rows(v).map((row) => ({ q: str(row?.q), a: str(row?.a) })).filter((r) => r.q && r.a)
  if (value.length > MAX_FAQS) return { error: `حداکثر ${MAX_FAQS} پرسش` }
  return { value }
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
    'scheduleText', 'metaTitle', 'metaDescription', 'ogImage', 'entryClipUrl',
  ]) {
    if (want(k)) data[k] = str(body[k])
  }
  for (const k of ['styleTraits', 'education', 'achievements']) {
    if (want(k)) data[k] = toList(body[k])
  }
  for (const [k, clean] of [['introVideoSources', toSources], ['teachingSamples', toSamples], ['gallery', toGallery], ['faqs', toFaqs]]) {
    if (!want(k)) continue
    const out = clean(body[k])
    if (out.error) return out
    data[k] = out.value
  }
  if (want('courseIds')) data.courseIds = toIds(body.courseIds)
  // `published` is not set here: approving and publishing are their own steps (workflowStatus).
  if (want('sortOrder')) data.sortOrder = int(body.sortOrder)

  // A mentor supervises; they have no class of their own to choose.
  if (data.type === 'MENTOR') {
    data.scheduleText = ''
    data.classMode = ''
  }
  return { data }
}

/**
 * Where an instructor is in the draft → approved → published workflow (AD-13). An
 * admin approves a draft, then publishes it; an unpublished draft that is edited
 * loses its approval (routes/instructors.js), so what goes live is what was approved.
 */
export function workflowStatus(row) {
  if (row?.published) return 'PUBLISHED'
  if (row?.approvedAt) return 'APPROVED'
  return 'DRAFT'
}

/** Content fields: changing any of them sends an approved, unpublished draft back to draft. */
export function touchesContent(data) {
  return Object.keys(data).some((k) => k !== 'sortOrder')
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
  for (const k of ['title', 'description', 'coverUrl', 'claimEvidence', 'riskNote']) {
    if (want(k)) data[k] = str(body[k])
  }
  if (want('financialClaim')) data.financialClaim = body.financialClaim === true || body.financialClaim === 'true'
  if (want('sources')) {
    const out = toSources(body.sources)
    if (out.error) return out
    data.sources = out.value
  }
  if (want('durationSec')) data.durationSec = body.durationSec === '' || body.durationSec == null ? null : Math.max(0, int(body.durationSec))
  if (want('featured')) data.featured = body.featured === true || body.featured === 'true'
  if (want('sortOrder')) data.sortOrder = int(body.sortOrder)
  return { data }
}

/**
 * Why a video cannot be published as it stands (SV-13), or '' when it can: a video
 * that states a financial result needs the evidence on file and a risk note to show.
 */
export function videoPublishBlocker(video) {
  if (promisesProfit(video)) return 'عنوان یا توضیح ویدئو نباید سود را تضمین کند'
  if (!video?.financialClaim) return ''
  if (!str(video.claimEvidence)) return 'ویدئوی دارای ادعای نتیجه مالی بدون ثبت مستندات منتشر نمی‌شود'
  if (!str(video.riskNote)) return 'ویدئوی دارای ادعای نتیجه مالی بدون توضیح ریسک منتشر نمی‌شود'
  return ''
}

/** Wording that promises a profit, which no video may carry, claim or not. */
const GUARANTEE_RE = /(تضمین|گارانتی)\s*(ی\s*)?(سود|درآمد|بازده|سوددهی)|(سود|درآمد|بازده)\s*(ی\s*)?(تضمینی|تضمین\s*شده|قطعی)/

// «… تضمین سود نیست» is a disclaimer, not a promise: dropped before the check.
const DENIAL_RE = /(تضمین|گارانتی)\s*(ی\s*)?(سود|درآمد|بازده|سوددهی)\s*(\S+\s*)?(نیست|نمی\S*|وجود\s*ندارد|ندارد)/g

export function promisesProfit(video) {
  const text = `${video?.title || ''} ${video?.description || ''}`.replace(DENIAL_RE, '')
  return GUARANTEE_RE.test(text)
}

/** A written review from the admin form. Returns { data } or { error }. */
export function cleanReview(body = {}, { partial = false } = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k)
  const want = (k) => !partial || has(k)
  const data = {}
  if (want('authorName')) {
    const name = str(body.authorName)
    if (!name) return { error: 'نام نویسنده نظر الزامی است' }
    data.authorName = name
  }
  if (want('text')) {
    const text = str(body.text)
    if (!text) return { error: 'متن نظر الزامی است' }
    if (text.length > 2000) return { error: 'متن نظر حداکثر ۲۰۰۰ نویسه باشد' }
    data.text = text
  }
  if (want('status')) {
    const status = str(body.status || 'DRAFT').toUpperCase()
    if (!STATUSES.includes(status)) return { error: 'وضعیت نامعتبر است' }
    data.status = status
  }
  if (want('courseLabel')) data.courseLabel = str(body.courseLabel)
  if (want('showName')) data.showName = body.showName === true || body.showName === 'true'
  if (want('sortOrder')) data.sortOrder = int(body.sortOrder)
  return { data }
}

/** Published reviews as the site sees them: the name only with consent. */
export function publicReviews(reviews = []) {
  return [...reviews]
    .filter((r) => r.status === 'PUBLISHED')
    .sort(byDisplayOrder)
    .map((r) => ({ id: r.id, text: r.text, courseLabel: r.courseLabel, authorName: r.showName ? r.authorName : '' }))
}

/**
 * The teachers in the order the picker shows them (AD-05): the admin's order, or with
 * `rotate`, that order shifted by one place a day, so no teacher is always first and
 * every visitor sees the same order on a given day. Mentors are not rotated.
 */
export function displayOrder(list, { rotate = false, day = Math.floor(Date.now() / 86_400_000) } = {}) {
  const mentors = list.filter((r) => r.type === 'MENTOR').sort(byDisplayOrder)
  const teachers = list.filter((r) => r.type !== 'MENTOR').sort(byDisplayOrder)
  if (rotate && teachers.length > 1) {
    const k = ((day % teachers.length) + teachers.length) % teachers.length
    teachers.push(...teachers.splice(0, k))
  }
  return [...mentors, ...teachers]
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
    sources: toSources(video.sources).value || [],
    coverUrl: video.coverUrl,
    durationSec: video.durationSec ?? null,
    featured: video.featured,
    // The risk note goes public with a claim; the evidence stays with the admin.
    financialClaim: video.financialClaim === true,
    riskNote: video.financialClaim ? str(video.riskNote) : '',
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
  const { createdAt, updatedAt, published, approvedAt, approvedBy, videos, reviews, ...rest } = row
  const out = { ...rest, courseIds: toIds(row.courseIds), faqs: toFaqs(row.faqs).value || [], updatedAt }
  if (Array.isArray(videos)) out.videos = publicVideos(videos)
  if (Array.isArray(reviews)) out.reviews = publicReviews(reviews)
  return out
}

/** Whether an instructor row is shown on the course with this ERP product id. */
export function teachesCourse(row, courseId) {
  return toIds(row.courseIds).includes(String(courseId))
}
