/** lib/checkout-log.js: a failed checkout answer is logged, without the buyer's identity values. Run: npm test (apps/server) */
process.env.JWT_SECRET ||= 'test'
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { prisma } = await import('../src/config.js')
const { logFailures, redactBody } = await import('../src/lib/checkout-log.js')

test('identity fields are reduced to filled / empty', () => {
  assert.deepEqual(redactBody({ nationalCode: '0012345678', address: ' ', items: [1] }), { nationalCode: '<filled>', address: '<empty>', items: [1] })
})

test('a 4xx answer is written with status, message and user; a 2xx is not', async () => {
  const rows = []
  prisma.checkoutError = { create: async ({ data }) => rows.push(data) }
  const req = { headers: { 'user-agent': 'UA' }, socket: { remoteAddress: '1.2.3.4' }, originalUrl: '/api/orders', body: { fatherName: 'x' } }
  const send = (status, body) => {
    const res = { statusCode: status, locals: { user: { id: 7, phone: '0912' } }, json: (b) => b }
    logFailures('order')(req, res, () => {})
    res.json(body)
  }
  send(201, { payUrl: 'u' })
  send(400, { message: 'bad' })
  await new Promise((r) => setImmediate(r))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].status, 400)
  assert.equal(rows[0].message, 'bad')
  assert.equal(rows[0].phone, '0912')
  assert.equal(rows[0].ip, '1.2.3.4')
  assert.match(rows[0].detail, /"fatherName":"<filled>"/)
})
