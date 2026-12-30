/** lib/storage.js: uploads go to the S3-compatible bucket and /uploads/<name> streams them back, with Range for video. Run: npm test (apps/server) */
process.env.JWT_SECRET ||= 'test'
process.env.S3_ENDPOINT = 'http://s2.test:9000'
process.env.S3_BUCKET = 'media'
process.env.S3_PREFIX = 'cms/'
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const fs = await import('node:fs')
const os = await import('node:os')
const path = await import('node:path')
const { Readable, PassThrough } = await import('node:stream')
const { S3Client } = await import('@aws-sdk/client-s3')
const storage = await import('../src/lib/storage.js')

let sent = []
let answer = null
S3Client.prototype.send = async function (cmd) {
  // Like the real client, read an upload's body before answering.
  let body
  if (cmd.input.Body?.pipe) {
    const chunks = []
    for await (const c of cmd.input.Body) chunks.push(c)
    body = Buffer.concat(chunks).toString()
  }
  sent.push({ name: cmd.constructor.name, input: cmd.input, body })
  if (typeof answer === 'function') return answer(cmd)
  return answer
}

function response() {
  const res = new PassThrough()
  res.statusCode = 200
  res.headers = {}
  res.status = (s) => ((res.statusCode = s), res)
  res.setHeader = (k, v) => (res.headers[k.toLowerCase()] = v)
  res.json = (b) => ((res.body = b), res.end())
  const chunks = []
  res.on('data', (c) => chunks.push(c))
  res.done = new Promise((r) => res.on('finish', () => r(Buffer.concat(chunks).toString())))
  return res
}
const request = (p, headers = {}) => ({ method: 'GET', path: p, headers, on() {} })

test('only plain generated names are served', () => {
  assert.equal(storage.isStoredName('mx1a2-abc123.mp4'), true)
  assert.equal(storage.isStoredName('../etc/passwd'), false)
  assert.equal(storage.isStoredName('a/b.png'), false)
  assert.equal(storage.isStoredName('.env'), false)
})

test('an upload is put under the prefix and its local copy removed', async () => {
  sent = []
  answer = {}
  const file = path.join(os.tmpdir(), `s2-test-${Date.now()}.png`)
  fs.writeFileSync(file, 'png-bytes')
  await storage.storeUploadedFile({ path: file, filename: 'abc.png', mimetype: 'image/png' })
  assert.equal(sent[0].name, 'PutObjectCommand')
  assert.equal(sent[0].input.Bucket, 'media')
  assert.equal(sent[0].input.Key, 'cms/abc.png')
  assert.equal(sent[0].input.ContentType, 'image/png')
  assert.equal(sent[0].input.ContentLength, 9)
  assert.equal(sent[0].body, 'png-bytes')
  assert.equal(fs.existsSync(file), false)
})

test('a Range request is passed on and answered 206', async () => {
  sent = []
  answer = { Body: Readable.from([Buffer.from('0123')]), ContentType: 'video/mp4', ContentLength: 4, ContentRange: 'bytes 0-3/100' }
  const res = response()
  await storage.serveFromBucket(request('/v.mp4', { range: 'bytes=0-3' }), res, () => assert.fail('next'))
  assert.equal(await res.done, '0123')
  assert.equal(sent[0].input.Key, 'cms/v.mp4')
  assert.equal(sent[0].input.Range, 'bytes=0-3')
  assert.equal(res.statusCode, 206)
  assert.equal(res.headers['content-range'], 'bytes 0-3/100')
  assert.equal(res.headers['accept-ranges'], 'bytes')
})

test('a missing object falls through to the next handler (404)', async () => {
  answer = () => {
    throw Object.assign(new Error('nope'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } })
  }
  let nexted = false
  await storage.serveFromBucket(request('/gone.png'), response(), () => (nexted = true))
  assert.equal(nexted, true)
})

test('the bucket being down answers 502, not 404', async () => {
  answer = () => {
    throw Object.assign(new Error('ECONNREFUSED'), { name: 'Error' })
  }
  const res = response()
  await storage.serveFromBucket(request('/x.png'), res, () => assert.fail('next'))
  assert.equal(res.statusCode, 502)
})

test('the settings test writes, reads back and deletes an object that /uploads never serves', async () => {
  sent = []
  let stored = null
  answer = (cmd) => {
    const n = cmd.constructor.name
    if (n === 'PutObjectCommand') stored = cmd.input.Body
    if (n === 'GetObjectCommand') return { Body: { transformToString: async () => stored } }
    return {}
  }
  const out = await storage.testBucket()
  assert.equal(out.ok, true)
  assert.deepEqual(sent.map((s) => s.name), ['HeadBucketCommand', 'PutObjectCommand', 'GetObjectCommand', 'DeleteObjectCommand'])
  const key = sent[1].input.Key
  assert.match(key, /^cms\/_s3-test-/)
  assert.equal(sent[3].input.Key, key)
  assert.equal(storage.isStoredName(key.slice('cms/'.length)), false)
})

test('the settings test stops at the step that failed and says why', async () => {
  sent = []
  answer = () => {
    throw Object.assign(new Error('Access Denied'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } })
  }
  const out = await storage.testBucket()
  assert.equal(out.ok, false)
  assert.equal(out.steps.length, 1)
  assert.equal(out.steps[0].id, 'bucket')
  assert.match(out.steps[0].detail, /HTTP 403 · AccessDenied · Access Denied/)
  assert.match(out.steps[0].hint, /S3_ACCESS_KEY/)
})

test('the settings summary never includes the secret key', () => {
  storage.S3.accessKeyId = 'admin-user'
  storage.S3.secretAccessKey = 'supersecret'
  const s = storage.storageSummary()
  assert.equal(s.enabled, true)
  assert.equal(s.hasSecret, true)
  assert.equal(s.accessKey, 'adm…er')
  assert.equal(JSON.stringify(s).includes('supersecret'), false)
})

test('new uploads live in a folder per kind: images, videos, captions', async () => {
  assert.equal(storage.uploadFolder('.png'), 'images')
  assert.equal(storage.uploadFolder('.JPG'), 'images')
  assert.equal(storage.uploadFolder('.mp4'), 'videos')
  assert.equal(storage.uploadFolder('.webm'), 'videos')
  assert.equal(storage.uploadFolder('.vtt'), 'captions')
  assert.equal(storage.isStoredName('images/mx1-abc.png'), true)
  assert.equal(storage.isStoredName('videos/mx1-abc.mp4'), true)
  assert.equal(storage.isStoredName('captions/mx1-abc.vtt'), true)
  assert.equal(storage.isStoredName('secret/mx1-abc.png'), false)
  assert.equal(storage.isStoredName('images/../x.png'), false)
  assert.equal(storage.isStoredName('images/a/b.png'), false)
  assert.equal(storage.isStoredName('images/'), false)

  sent = []
  answer = {}
  const file = path.join(os.tmpdir(), `s2-test-${Date.now()}.mp4`)
  fs.writeFileSync(file, 'mp4')
  await storage.storeUploadedFile({ path: file, filename: 'v.mp4', mimetype: 'video/mp4' }, 'videos/v.mp4')
  assert.equal(sent[0].input.Key, 'cms/videos/v.mp4')

  sent = []
  answer = { Body: Readable.from([Buffer.from('img')]), ContentType: 'image/png', ContentLength: 3 }
  const res = response()
  await storage.serveFromBucket(request('/images/x.png'), res, () => assert.fail('next'))
  await res.done
  assert.equal(sent[0].input.Key, 'cms/images/x.png')
})
