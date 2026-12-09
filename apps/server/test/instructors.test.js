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
  assert.equal(data.published, false)
})

test('a partial update only touches the fields sent', () => {
  assert.deepEqual(lib.cleanInstructor({ published: true }, { partial: true }).data, { published: true })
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
