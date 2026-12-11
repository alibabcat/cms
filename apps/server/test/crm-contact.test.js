process.env.JWT_SECRET ||= 'test'
process.env.CRM_INBOUND_URL = 'http://crm.test/api/integrations/leads/inbound'
process.env.CRM_API_KEY = 'crm-key'

const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { cleanAttribution, normalizeMobile, sendLeadToCrm } = await import('../src/services/crm.js')

test('normalizeMobile converts Persian and Arabic numerals and country codes', () => {
  assert.equal(normalizeMobile('۰۹۱۲۳۴۵۶۷۸۹'), '09123456789')
  assert.equal(normalizeMobile('٠٩١٢٣٤٥٦٧٨٩'), '09123456789')
  assert.equal(normalizeMobile('+۹۸۹۱۲۳۴۵۶۷۸۹'), '09123456789')
  assert.equal(normalizeMobile('0098 912 345 6789'), '09123456789')
  assert.equal(normalizeMobile('9123456789'), '09123456789')
})

test('sendLeadToCrm forwards Persian-digit phone and subject in customValues', async () => {
  let sent = null
  globalThis.fetch = async (url, init) => {
    sent = { url, headers: init.headers, body: JSON.parse(init.body) }
    return { ok: true, status: 201, json: async () => ({ duplicate: false, data: { id: 'lead-1' } }) }
  }

  const res = await sendLeadToCrm({
    name: 'رضا احمدی',
    phone: '۰۹۱۲۳۴۵۶۷۸۹',
    email: 'reza@example.com',
    subject: 'درخواست مشاوره دوره',
    message: 'سلام، راهنمایی می‌خواهم',
  })

  assert.equal(res.ok, true)
  assert.equal(sent.url, 'http://crm.test/api/integrations/leads/inbound')
  assert.equal(sent.body.mobile, '09123456789')
  assert.equal(sent.body.customValues.subject, 'درخواست مشاوره دوره')
  assert.match(sent.body.customValues.message, /موضوع: درخواست مشاوره دوره/)
  assert.match(sent.body.customValues.message, /سلام، راهنمایی می‌خواهم/)
})

test('sendLeadToCrm sends the form name, UTM campaign, landing page and referrer', async () => {
  let sent = null
  globalThis.fetch = async (url, init) => {
    sent = JSON.parse(init.body)
    return { ok: true, status: 201, json: async () => ({ duplicate: false, data: { id: 'lead-2' } }) }
  }

  await sendLeadToCrm({
    name: 'رضا احمدی',
    phone: '09123456789',
    message: 'سلام',
    form: 'صفحه تماس',
    utm: { utm_source: 'instagram', utm_campaign: ' yalda ', evil: 'x', utm_term: '' },
    landingPage: '/contact?utm_source=instagram',
    referrer: 'https://instagram.com/',
  })

  assert.equal(sent.customValues.form, 'صفحه تماس')
  assert.deepEqual(sent.customValues.utm, { utm_source: 'instagram', utm_campaign: 'yalda' })
  assert.equal(sent.customValues.landingPage, '/contact?utm_source=instagram')
  assert.equal(sent.customValues.referrer, 'https://instagram.com/')
})

test('sendLeadToCrm leaves attribution out when the browser had none', async () => {
  let sent = null
  globalThis.fetch = async (url, init) => {
    sent = JSON.parse(init.body)
    return { ok: true, status: 201, json: async () => ({}) }
  }
  await sendLeadToCrm({ name: 'رضا احمدی', phone: '09123456789', message: 'سلام', utm: 'nope' })
  assert.equal('utm' in sent.customValues, false)
  assert.equal('form' in sent.customValues, false)
})

test('cleanAttribution keeps utm_* keys, the landing page and the referrer, or returns null', () => {
  assert.deepEqual(
    cleanAttribution({ utm: { utm_source: ' instagram ', evil: 'x', utm_term: '' }, landingPage: '/questionnaire?utm_source=instagram', referrer: 'https://instagram.com/', name: 'x' }),
    { utm: { utm_source: 'instagram' }, landingPage: '/questionnaire?utm_source=instagram', referrer: 'https://instagram.com/' },
  )
  assert.equal(cleanAttribution({}), null)
  assert.equal(cleanAttribution({ utm: 'nope', landingPage: 5 }), null)
  assert.equal(cleanAttribution(null), null)
})
