/** lib/instructors.js, lib/erp-teachers.js and the media check in routes/uploads.js: what the public site may see, and admin input. Run: npm test (apps/server) */
process.env.JWT_SECRET ||= 'test'
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const lib = await import('../src/lib/instructors.js')
const { mediaMatches } = await import('../src/routes/uploads.js')
const teachers = await import('../src/lib/erp-teachers.js')

const student = (over = {}) => ({ id: 1, name: 'سارا', photoUrl: '/uploads/s.jpg', showName: false, courseLabel: 'فراوانی', attendedAt: '۱۴۰۴', consentNote: 'پرونده ۱۲', status: 'PUBLISHED', ...over })
const video = (over = {}) => ({ id: 1, title: 't', description: '', videoUrl: '/uploads/v.mp4', coverUrl: '', durationSec: 60, featured: false, sortOrder: 0, status: 'PUBLISHED', teacherId: 't-3', student: student(), ...over })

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
  assert.equal(out.videos[0].teacherId, 't-3')
})

test('a partial update only touches the fields sent', () => {
  assert.deepEqual(lib.cleanVideo({ teacherId: '' }, { partial: true }).data, { teacherId: null })
  assert.deepEqual(lib.cleanVideo({ teacherId: ' t-1 ' }, { partial: true }).data, { teacherId: 't-1' })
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

test('a public video carries its qualities', () => {
  const v = lib.publicVideo(video({ sources: [{ quality: '720p', url: '/uploads/v-720.mp4' }] }))
  assert.deepEqual(v.sources, [{ quality: '720p', url: '/uploads/v-720.mp4' }])
  assert.deepEqual(lib.publicVideo(video()).sources, [])
  assert.deepEqual(lib.cleanVideo({ sources: [{ quality: '480p', url: '/x' }] }, { partial: true }).data, { sources: [{ quality: '480p', url: '/x' }] })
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

// ---------- Teachers from the ERP (lib/erp-teachers.js) ----------

const erpTeacher = (over = {}) => ({
  id: 'uuid-ali', slug: 'ali', type: 'TEACHER', name: 'علی', sortOrder: 0,
  portraitUrl: '/api/public/product-images/a.jpg', poseUrl: '/api/public/product-images/pose.png', transitionGifUrl: '/api/public/product-images/move.gif',
  cutoutUrl: '/uploads/old-cutout.png', introVideoCover: '', ogImage: '',
  gallery: [{ url: '/api/public/product-images/g.jpg', caption: '' }], teachingSamples: [], faqs: [],
  courses: [
    { productId: 'p1', classMode: 'online', scheduleText: 'شنبه', sortOrder: 1, seats: { capacity: 35, taken: 35, remaining: 0, full: true } },
    { productId: 'p2', classMode: 'in_person', scheduleText: 'یکشنبه', sortOrder: 0, seats: { capacity: 35, taken: 1, remaining: 34, full: false } },
  ],
  ...over,
})

test('an ERP teacher reads like the old rows: ERP pictures through /erp-media, old uploads untouched', () => {
  const row = teachers.toInstructorRow(erpTeacher())
  assert.equal(row.portraitUrl, '/erp-media/api/public/product-images/a.jpg')
  assert.equal(row.cutoutUrl, '/uploads/old-cutout.png')
  assert.equal(row.poseUrl, '/erp-media/api/public/product-images/pose.png')
  assert.equal(row.transitionGifUrl, '/erp-media/api/public/product-images/move.gif')
  assert.equal(row.gallery[0].url, '/erp-media/api/public/product-images/g.jpg')
  assert.deepEqual(row.courseIds, ['p1', 'p2'])
})

test('a course lineup carries that course\'s class and seats; a full class says so', () => {
  const rows = [teachers.toInstructorRow(erpTeacher()), teachers.toInstructorRow(erpTeacher({ id: 'm', slug: 'kia', type: 'MENTOR', courses: [{ productId: 'p1', seats: null, classMode: '', scheduleText: '' }] }))]
  const p1 = teachers.forCourse(rows, 'p1')
  assert.deepEqual(p1.map((r) => r.slug), ['kia', 'ali'])
  assert.equal(p1[1].seats.full, true)
  assert.equal(p1[1].scheduleText, 'شنبه')
  const p2 = teachers.forCourse(rows, 'p2')
  assert.deepEqual(p2.map((r) => r.slug), ['ali'])
  assert.equal(p2[0].seats.remaining, 34)
  assert.deepEqual(teachers.forCourse(rows, 'p9'), [])
})

test('the ERP down: the last list stands; with none, it throws', async () => {
  teachers.resetTeacherCache()
  const realFetch = globalThis.fetch
  try {
    globalThis.fetch = async () => { throw new Error('ECONNREFUSED') }
    await assert.rejects(teachers.erpTeachers({ fresh: true }))
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: [erpTeacher()] }) })
    assert.equal((await teachers.erpTeachers({ fresh: true }))[0].slug, 'ali')
    globalThis.fetch = async () => ({ ok: false, status: 502, json: async () => ({}) })
    assert.equal((await teachers.erpTeachers({ fresh: true }))[0].slug, 'ali')
  } finally {
    globalThis.fetch = realFetch
    teachers.resetTeacherCache()
  }
})

test('a class shows its days and its own hours, in Persian digits', async () => {
  const { classSchedule } = await import('../src/lib/erp-teachers.js')
  assert.equal(classSchedule({ scheduleText: 'شنبه', startTime: '10:00', endTime: '12:30' }), 'شنبه · ساعت ۱۰:۰۰ تا ۱۲:۳۰')
  assert.equal(classSchedule({ scheduleText: 'شنبه', startTime: '', endTime: '' }), 'شنبه')
  assert.equal(classSchedule({ startTime: '18:00', endTime: '20:00' }), 'ساعت ۱۸:۰۰ تا ۲۰:۰۰')
  assert.equal(classSchedule(undefined), '')
})
