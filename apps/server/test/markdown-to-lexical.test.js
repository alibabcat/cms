/**
 * lib/markdown-to-lexical.js: the MDX articles' Markdown, as Lexical editor state, so
 * they can be moved into the database and edited in /admin.
 *
 * Run: pnpm test (apps/server)
 */
const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const fs = await import('node:fs')
const path = await import('node:path')
const { fileURLToPath } = await import('node:url')
const m = await import('../src/lib/markdown-to-lexical.js')

test('headings, emphasis, links', () => {
  const { root } = m.markdownToLexical('## عنوان\n\nمتن **پررنگ _کج_** و [لینک](https://x.ir)')
  assert.equal(root.type, 'root')
  assert.equal(root.children[0].type, 'heading')
  assert.equal(root.children[0].tag, 'h2')
  const para = root.children[1].children
  assert.deepEqual(para.filter((n) => n.type === 'text').map((n) => [n.text, n.format]), [['متن ', 0], ['پررنگ ', 1], ['کج', 3], [' و ', 0]])
  assert.equal(para.at(-1).type, 'link')
  assert.equal(para.at(-1).url, 'https://x.ir')
  assert.equal(para.at(-1).children[0].text, 'لینک')
})

test('gfm table: header row then body rows', () => {
  const { root } = m.markdownToLexical('| a | b |\n|---|---|\n| 1 | 2 |')
  const t = root.children[0]
  assert.equal(t.type, 'table')
  assert.equal(t.children.length, 2)
  assert.equal(t.children[0].children[0].headerState, 1)
  assert.equal(t.children[1].children[1].headerState, 0)
  assert.equal(t.children[1].children[1].children[0].children[0].text, '2')
})

test('lists unwrap paragraphs, quote and rule', () => {
  const { root } = m.markdownToLexical('- **ویژگی**: یک\n- دو\n\n> نقل\n\n---\n\n1. اول')
  assert.equal(root.children[0].listType, 'bullet')
  assert.equal(root.children[0].tag, 'ul')
  assert.equal(root.children[0].children[0].type, 'listitem')
  assert.equal(root.children[0].children[0].children[0].format, 1)
  assert.equal(root.children[1].type, 'quote')
  assert.equal(root.children[1].children[0].text, 'نقل')
  assert.equal(root.children[2].type, 'horizontalrule')
  assert.equal(root.children[3].listType, 'number')
  assert.equal(root.children[3].start, 1)
})

test('parseMdxArticle reads meta and body', () => {
  const { meta, body } = m.parseMdxArticle("export const meta = {\n  slug: 'a',\n  title: 'ت',\n}\n\nمتن")
  assert.deepEqual(meta, { slug: 'a', title: 'ت' })
  assert.equal(body.trim(), 'متن')
})

const ALLOWED = new Set(['root', 'paragraph', 'heading', 'text', 'link', 'list', 'listitem', 'quote', 'table', 'tablerow', 'tablecell', 'horizontalrule', 'linebreak', 'image'])
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'website', 'src', 'content', 'articles')
const exists = fs.existsSync(dir)

test('every real MDX article converts without unknown nodes', { skip: !exists }, () => {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.mdx'))
  assert.ok(files.length > 0)
  for (const f of files) {
    const { meta, body } = m.parseMdxArticle(fs.readFileSync(path.join(dir, f), 'utf8'))
    assert.ok(meta.slug && meta.title, f)
    const seen = new Set()
    const walk = (n) => { seen.add(n.type); (n.children || []).forEach(walk) }
    walk(m.markdownToLexical(body).root)
    const unknown = [...seen].filter((t) => !ALLOWED.has(t))
    assert.deepEqual(unknown, [], `${f}: ${unknown}`)
  }
})
