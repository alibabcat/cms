/**
 * Articles written in the website's /admin. The body is the Lexical editor's state,
 * stored as JSON text in `contentJson`; `content` holds its plain text, which is what
 * the public search matches against. Only the fields below are ever written.
 */

export const slugify = (s) =>
  String(s).trim().toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || `post-${Date.now()}`

const BLOCKS = new Set(['paragraph', 'heading', 'quote', 'listitem', 'tablecell', 'code'])

/** The text of every text node, one line per block. */
export function lexicalText(state) {
  const lines = []
  let line = ''
  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'text' && typeof node.text === 'string') line += node.text
    else if (node.type === 'linebreak') line += '\n'
    const isBlock = BLOCKS.has(node.type)
    if (isBlock && line) { lines.push(line); line = '' }
    if (Array.isArray(node.children)) node.children.forEach(walk)
    if (isBlock && line) { lines.push(line); line = '' }
  }
  walk(state?.root)
  if (line) lines.push(line)
  return lines.map((l) => l.trim()).filter(Boolean).join('\n')
}

function parseState(value) {
  let state = value
  if (typeof value === 'string') {
    try { state = JSON.parse(value) } catch { return null }
  }
  return state && typeof state === 'object' && state.root?.type === 'root' ? state : null
}

const TEXT_FIELDS = ['title', 'excerpt', 'cover', 'author', 'tags']

/**
 * The admin's form, reduced to what an article may hold. `partial` (an edit) lets any
 * field be left out, but a title that is sent must not be empty.
 */
export function cleanArticleInput(body = {}, { partial = false } = {}) {
  const data = {}
  for (const key of TEXT_FIELDS) {
    if (body[key] !== undefined && body[key] !== null) data[key] = String(body[key]).trim()
  }
  if ((!partial || 'title' in data) && !data.title) return { error: 'عنوان الزامی است' }

  if (body.contentJson !== undefined && body.contentJson !== null && body.contentJson !== '') {
    const state = parseState(body.contentJson)
    if (!state) return { error: 'محتوای مقاله نامعتبر است' }
    data.contentJson = JSON.stringify(state)
    data.content = lexicalText(state)
  }

  if (body.published !== undefined) data.published = body.published === true || body.published === 'true' || body.published === 1 || body.published === '1'

  const slug = body.slug ? String(body.slug).trim() : ''
  if (slug) data.slug = slugify(slug)
  else if (!partial) data.slug = slugify(data.title) // an edit keeps its address
  return { data }
}

/** What the public list shows: no body, no draft flag. */
export function articleSummary(row) {
  const { id, title, slug, excerpt, cover, author, tags, createdAt, updatedAt } = row
  return { id, title, slug, excerpt, cover, author, tags, createdAt, updatedAt }
}

/** One public article: the summary plus the parsed editor state (null when there is none). */
export function articleDetail(row) {
  return { ...articleSummary(row), contentJson: row.contentJson ? parseState(row.contentJson) : null }
}
