/**
 * lib/links-page.js: the links page (/<slug>, e.g. /kia-links) as the admin saves it.
 *
 * Run: pnpm test (apps/server)
 */
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const p = await import('../src/lib/links-page.js')

test('the address is lower-case letters, digits and dashes', () => {
  assert.equal(p.cleanPageSlug(' Team Links '), 'team-links')
  assert.equal(p.cleanPageSlug('../admin'), '')
  assert.equal(p.cleanPageSlug('-x'), '')
})

test('a link opens http(s), tel:, mailto: or a page of this site; a bare host gets https', () => {
  assert.equal(p.cleanLinkUrl('t.me/kiawosch'), 'https://t.me/kiawosch')
  assert.equal(p.cleanLinkUrl('https://kiawosch.com/x?y=1'), 'https://kiawosch.com/x?y=1')
  assert.equal(p.cleanLinkUrl('/questionnaire'), '/questionnaire')
  assert.equal(p.cleanLinkUrl('tel:+989121234567'), 'tel:+989121234567')
  assert.equal(p.cleanLinkUrl('javascript:alert(1)'), '')
  assert.equal(p.cleanLinkUrl('//evil.com'), '')
  assert.equal(p.cleanLinkUrl('hello'), '')
})

test('the page is cleaned: empty rows dropped, a bad row or address refused', () => {
  const { value } = p.cleanLinksPage(JSON.stringify({ slug: 'Team', title: ' لینک‌های   تیم ', links: [{ title: 'کانال', url: 't.me/kiawosch' }, { title: '', url: '' }], extra: 1 }))
  assert.deepEqual(value, { slug: 'team', title: 'لینک‌های تیم', description: '', links: [{ title: 'کانال', url: 'https://t.me/kiawosch' }] })
  assert.match(p.cleanLinksPage({ slug: 'تیم' }).error, /آدرس/)
  assert.match(p.cleanLinksPage({ links: [{ title: 'x', url: 'javascript:1' }] }).error, /«x»/)
  assert.match(p.cleanLinksPage({ links: [{ url: 'https://a.com' }] }).error, /عنوان/)
  assert.deepEqual(p.cleanLinksPage('').value, { slug: '', title: '', description: '', links: [] })
  assert.match(p.cleanLinksPage('{bad').error, /نامعتبر/)
})

test('an address the site already uses is refused', () => {
  assert.match(p.cleanLinksPage({ slug: 'admin' }).error, /«admin»/)
  assert.match(p.cleanLinksPage({ slug: 'Courses' }).error, /«courses»/)
  assert.equal(p.cleanLinksPage({ slug: 'kia-links' }).value.slug, 'kia-links')
})
