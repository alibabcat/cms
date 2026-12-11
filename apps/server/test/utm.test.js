const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { normalizeUtmDate } = await import('../src/lib/utm.js')
process.env.JWT_SECRET ||= 'test'
const { cleanUtm } = await import('../src/services/crm.js')

test('utm_date variants of one Jalali date become 1405_09_10', () => {
  for (const v of ['1405_09_10', '1405-9-10', '1405/09/10', ' 1405.09.10 ', '۱۴۰۵_۰۹_۱۰', '١٤٠٥-٠٩-١٠']) {
    assert.equal(normalizeUtmDate(v), '1405_09_10', v)
  }
})

test('a utm_date that is not a date is kept as sent; an impossible one too', () => {
  assert.equal(normalizeUtmDate('yalda-week'), 'yalda-week')
  assert.equal(normalizeUtmDate('1405_13_10'), '1405_13_10')
  assert.equal(normalizeUtmDate(undefined), '')
})

test('forms keep utm_date, folded, with the other UTM keys', () => {
  assert.deepEqual(cleanUtm({ utm_source: 'instagram', utm_date: '1405-9-10', other: 'x' }), { utm_source: 'instagram', utm_date: '1405_09_10' })
})
