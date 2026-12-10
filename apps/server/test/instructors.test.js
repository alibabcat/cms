/** lib/instructors.js and the media check in routes/uploads.js: what the public site may see, and admin input. Run: npm test (apps/server) */
process.env.JWT_SECRET ||= 'test'
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const lib = await import('../src/lib/instructors.js')
const { mediaMatches } = await import('../src/routes/uploads.js')

const student = (over = {}) => ({ id: 1, name: 'سارا', photoUrl: '/uploads/s.jpg', showName: false, courseLabel: 'فراوانی', attendedAt: '۱۴۰۴', consentNote: 'پرونده ۱۲', status: 'PUBLISHED', ...over })
const video = (over = {}) => ({ id: 1, title: 't', description: '', videoUrl: '/uploads/v.mp4', coverUrl: '', durationSec: 60, featured: false, sortOrder: 0, status: 'PUBLISHED', instructorId: 3, student: student(), ...over })

test('a student name and photo are public only with consent; the consent note never is', () => {
  const hidden = lib.publicVideo(video())
  assert.equal(hidden.student.name, '')
  assert.equal(hidden.student.photoUrl, '')
  const shown = lib.publicVideo(video({ student: student({ showName: true }) }))
  assert.equal(shown.student.name, 'سارا')
  for (const v of [hidden, shown]) assert.doesNotMatch(JSON.stringify(v), /پرونده ۱۲|consentNote/)
})

test('a video is public only when it and its student are both PUBLISHED', () => {
  assert.equal(lib.publicVideo(video({ status: 'APPROVED' })), null)
  assert.equal(lib.publicVideo(video({ student: student({ status: 'DRAFT' }) })), null)
  const list = lib.publicVideos([video({ id: 1, sortOrder: 2 }), video({ id: 2, status: 'DRAFT' }), video({ id: 3, featured: true, sortOrder: 9 })])
  assert.deepEqual(list.map((v) => v.id), [3, 1])
})

test('the public instructor drops admin fields and filters its videos', () => {
  const out = lib.publicInstructor({ id: 3, slug: 'ali', name: 'علی', published: true, createdAt: new Date(), updatedAt: new Date(), courseIds: [12], videos: [video(), video({ id: 2, status: 'DRAFT' })] })
  assert.equal('published' in out, false)
  assert.equal('createdAt' in out, false)
  assert.deepEqual(out.courseIds, ['12'])
  assert.equal(out.videos.length, 1)
  assert.equal(lib.teachesCourse({ courseIds: ['12'] }, 12), true)
  assert.equal(lib.teachesCourse({ courseIds: ['12'] }, 13), false)
})

test('instructor input: slug format, required name, summary word limit, mentor has no class', () => {
  assert.match(lib.cleanInstructor({ slug: 'Ali Rezaei', name: 'x' }).error, /نامک/)
  assert.match(lib.cleanInstructor({ slug: 'ali', name: ' ' }).error, /نام/)
  assert.match(lib.cleanInstructor({ slug: 'ali', name: 'x', summary: 'واژه '.repeat(101) }).error, /۱۰۰|100/)
  const { data } = lib.cleanInstructor({ slug: 'kiawosch', name: 'استاد کیاوش', type: 'mentor', scheduleText: 'شنبه', classMode: 'online', education: 'الف\n\nب', courseIds: '12\n12' })
  assert.equal(data.type, 'MENTOR')
  assert.equal(data.scheduleText, '')
  assert.equal(data.classMode, '')
  assert.deepEqual(data.education, ['الف', 'ب'])
  assert.deepEqual(data.courseIds, ['12'])
  // Publishing is its own step (POST /instructors/:id/workflow), never part of an edit.
  assert.equal('published' in data, false)
})

test('a partial update only touches the fields sent', () => {
  assert.deepEqual(lib.cleanInstructor({ sortOrder: '3', published: true }, { partial: true }).data, { sortOrder: 3 })
  assert.deepEqual(lib.cleanVideo({ instructorId: '' }, { partial: true }).data, { instructorId: null })
  assert.match(lib.cleanVideo({ status: 'LIVE', videoUrl: 'x' }).error, /وضعیت/)
})

test('an uploaded video or caption must match its extension', () => {
  const mp4 = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0])
  assert.equal(mediaMatches('.mp4', mp4), true)
  assert.equal(mediaMatches('.webm', webm), true)
  assert.equal(mediaMatches('.vtt', Buffer.from('\uFEFFWEBVTT\n')), true)
  assert.equal(mediaMatches('.mp4', webm), false)
  assert.equal(mediaMatches('.vtt', Buffer.from('<script>')), false)
})

test('video qualities: one per known quality, best first, empty rows dropped', () => {
  const out = lib.toSources([
    { quality: '480p', url: '/uploads/a-480.mp4' },
    { quality: '1080P', url: '/uploads/a-1080.mp4' },
    { quality: '720p', url: '' },
  ])
  assert.deepEqual(out.value, [
    { quality: '1080p', url: '/uploads/a-1080.mp4' },
    { quality: '480p', url: '/uploads/a-480.mp4' },
  ])
  assert.match(lib.toSources([{ quality: '999p', url: '/x.mp4' }]).error, /کیفیت/)
  assert.match(lib.toSources([{ quality: '720p', url: '/a' }, { quality: '720p', url: '/b' }]).error, /دو بار/)
  assert.deepEqual(lib.toSources(undefined).value, [])
})

test('teaching samples and gallery are cleaned with the instructor', () => {
  const { data, error } = lib.cleanInstructor(
    {
      teachingSamples: [{ title: 'جلسه ۱', videoUrl: '/uploads/s.mp4', sources: [{ quality: '720p', url: '/uploads/s-720.mp4' }] }, { title: 'بدون ویدئو' }],
      gallery: [{ url: '/uploads/g.jpg', caption: 'کلاس' }, { caption: 'بدون تصویر' }],
      introVideoSources: [{ quality: '360p', url: '/uploads/i-360.mp4' }],
    },
    { partial: true },
  )
  assert.equal(error, undefined)
  assert.deepEqual(data.teachingSamples, [{ title: 'جلسه ۱', videoUrl: '/uploads/s.mp4', coverUrl: '', sources: [{ quality: '720p', url: '/uploads/s-720.mp4' }] }])
  assert.deepEqual(data.gallery, [{ url: '/uploads/g.jpg', caption: 'کلاس' }])
  assert.deepEqual(data.introVideoSources, [{ quality: '360p', url: '/uploads/i-360.mp4' }])
  assert.match(lib.cleanInstructor({ teachingSamples: [{ videoUrl: '/a', sources: [{ quality: 'hd', url: '/b' }] }] }, { partial: true }).error, /کیفیت/)
})

test('a public video carries its qualities', () => {
  const v = lib.publicVideo(video({ sources: [{ quality: '720p', url: '/uploads/v-720.mp4' }] }))
  assert.deepEqual(v.sources, [{ quality: '720p', url: '/uploads/v-720.mp4' }])
  assert.deepEqual(lib.publicVideo(video()).sources, [])
  assert.deepEqual(lib.cleanVideo({ sources: [{ quality: '480p', url: '/x' }] }, { partial: true }).data, { sources: [{ quality: '480p', url: '/x' }] })
})

test('the workflow: draft, then approved, then published; only content edits clear an approval', () => {
  assert.equal(lib.workflowStatus({}), 'DRAFT')
  assert.equal(lib.workflowStatus({ approvedAt: new Date() }), 'APPROVED')
  assert.equal(lib.workflowStatus({ published: true, approvedAt: null }), 'PUBLISHED')
  assert.equal(lib.touchesContent({ sortOrder: 2 }), false)
  assert.equal(lib.touchesContent({ bio: 'x' }), true)
})

test('FAQs and the entry clip are cleaned with the instructor', () => {
  const { data } = lib.cleanInstructor({ faqs: [{ q: 'کلاس کی است؟', a: 'شنبه‌ها' }, { q: 'بدون پاسخ' }], entryClipUrl: ' /uploads/c.mp4 ' }, { partial: true })
  assert.deepEqual(data.faqs, [{ q: 'کلاس کی است؟', a: 'شنبه‌ها' }])
  assert.equal(data.entryClipUrl, '/uploads/c.mp4')
})

test('a video with a financial claim needs evidence and a risk note; none may promise profit', () => {
  assert.equal(lib.videoPublishBlocker({ title: 'تجربه من' }), '')
  assert.match(lib.videoPublishBlocker({ financialClaim: true, riskNote: 'ریسک دارد' }), /مستندات/)
  assert.match(lib.videoPublishBlocker({ financialClaim: true, claimEvidence: 'صورتحساب' }), /ریسک/)
  assert.equal(lib.videoPublishBlocker({ financialClaim: true, claimEvidence: 'صورتحساب', riskNote: 'ریسک دارد' }), '')
  assert.match(lib.videoPublishBlocker({ title: 'سود تضمینی در یک ماه' }), /تضمین/)
  assert.match(lib.videoPublishBlocker({ description: 'با تضمین سود' }), /تضمین/)
  assert.equal(lib.videoPublishBlocker({ description: 'این تجربه تضمین سود نیست' }), '')
  // The evidence stays private; the risk note goes with the claim.
  const pub = lib.publicVideo(video({ financialClaim: true, claimEvidence: 'پرونده ۹', riskNote: 'ریسک دارد' }))
  assert.equal(pub.riskNote, 'ریسک دارد')
  assert.doesNotMatch(JSON.stringify(pub), /پرونده ۹|claimEvidence/)
})

test('reviews: names only with consent, only published ones', () => {
  const list = lib.publicReviews([
    { id: 1, authorName: 'رضا', showName: false, text: 'خوب', status: 'PUBLISHED', sortOrder: 0 },
    { id: 2, authorName: 'مینا', showName: true, text: 'عالی', status: 'PUBLISHED', sortOrder: 1 },
    { id: 3, authorName: 'x', showName: true, text: 'y', status: 'DRAFT', sortOrder: 0 },
  ])
  assert.deepEqual(list.map((r) => [r.id, r.authorName]), [[1, ''], [2, 'مینا']])
  assert.match(lib.cleanReview({ authorName: 'a' }).error, /متن/)
  const out = lib.publicInstructor({ id: 1, slug: 'a', name: 'a', approvedAt: new Date(), approvedBy: 'مدیر', reviews: [{ id: 1, authorName: 'x', showName: false, text: 't', status: 'PUBLISHED' }] })
  assert.equal('approvedBy' in out, false)
  assert.equal(out.reviews.length, 1)
})

test('display order: mentors first; rotate shifts the teachers one place a day', () => {
  const rows = [
    { id: 1, type: 'TEACHER', sortOrder: 0 },
    { id: 2, type: 'TEACHER', sortOrder: 1 },
    { id: 3, type: 'TEACHER', sortOrder: 2 },
    { id: 9, type: 'MENTOR', sortOrder: 0 },
  ]
  assert.deepEqual(lib.displayOrder(rows).map((r) => r.id), [9, 1, 2, 3])
  assert.deepEqual(lib.displayOrder(rows, { rotate: true, day: 1 }).map((r) => r.id), [9, 2, 3, 1])
  assert.deepEqual(lib.displayOrder(rows, { rotate: true, day: 3 }).map((r) => r.id), [9, 1, 2, 3])
})
