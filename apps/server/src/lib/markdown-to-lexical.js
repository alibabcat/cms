/**
 * Markdown (the body of an MDX article) as a serialized Lexical editor state, the same
 * shape the /admin editor saves. Used once, to move the MDX articles into the database
 * (scripts/import-mdx-articles.js). Covers what the articles use: headings, emphasis,
 * links, lists, quotes, GFM tables, rules, line breaks and images.
 */
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'

const BOLD = 1
const ITALIC = 2
const STRIKE = 4
const CODE = 16

const element = (type, children, extra = {}) => ({ type, children, direction: 'rtl', format: '', indent: 0, version: 1, ...extra })
const text = (value, format = 0) => ({ type: 'text', text: value, format, detail: 0, mode: 'normal', style: '', version: 1 })
const linebreak = () => ({ type: 'linebreak', version: 1 })

/** Inline mdast nodes as Lexical text, link and linebreak nodes; `format` carries nesting. */
function inline(nodes = [], format = 0) {
  const out = []
  for (const n of nodes) {
    switch (n.type) {
      case 'text': if (n.value) out.push(text(n.value, format)); break
      case 'strong': out.push(...inline(n.children, format | BOLD)); break
      case 'emphasis': out.push(...inline(n.children, format | ITALIC)); break
      case 'delete': out.push(...inline(n.children, format | STRIKE)); break
      case 'inlineCode': out.push(text(n.value, format | CODE)); break
      case 'break': out.push(linebreak()); break
      case 'link': out.push(element('link', inline(n.children, format), { url: n.url, rel: null, target: null, title: n.title || null })); break
      case 'image': out.push({ type: 'image', version: 1, src: n.url, alt: n.alt || '', width: 0, height: 0 }); break
      default:
        if (n.children) out.push(...inline(n.children, format))
        else if (n.value) out.push(text(n.value, format))
    }
  }
  return out
}

const paragraph = (children) => element('paragraph', children, { textFormat: 0, textStyle: '' })

function block(n) {
  switch (n.type) {
    case 'heading': return element('heading', inline(n.children), { tag: `h${Math.min(Math.max(n.depth, 2), 4)}` })
    case 'paragraph': {
      // A paragraph holding only an image becomes the image block itself.
      if (n.children.length === 1 && n.children[0].type === 'image') return inline(n.children)[0]
      return paragraph(inline(n.children))
    }
    case 'list':
      return element('list', n.children.map((item, i) => listItem(item, i + 1)), {
        listType: n.ordered ? 'number' : 'bullet',
        tag: n.ordered ? 'ol' : 'ul',
        start: n.ordered ? (n.start ?? 1) : 1,
      })
    case 'blockquote': {
      const children = []
      n.children.forEach((c, i) => {
        if (i > 0) children.push(linebreak())
        children.push(...(c.type === 'paragraph' ? inline(c.children) : inline([c])))
      })
      return element('quote', children)
    }
    case 'table':
      return {
        type: 'table', version: 1, direction: 'rtl', format: '', indent: 0,
        children: n.children.map((row, r) => ({
          type: 'tablerow', version: 1, direction: 'rtl', format: '', indent: 0,
          children: row.children.map((cell) => ({
            type: 'tablecell', version: 1, direction: 'rtl', format: '', indent: 0,
            headerState: r === 0 ? 1 : 0, colSpan: 1, rowSpan: 1, backgroundColor: null,
            children: [paragraph(inline(cell.children))],
          })),
        })),
      }
    case 'thematicBreak': return { type: 'horizontalrule', version: 1 }
    case 'html': return null
    default: {
      const children = inline([n])
      return children.length ? paragraph(children) : null
    }
  }
}

function listItem(item, value) {
  const children = []
  item.children.forEach((c, i) => {
    if (c.type === 'paragraph') {
      if (i > 0 && children.length) children.push(linebreak())
      children.push(...inline(c.children))
    } else {
      const b = block(c)
      if (b) children.push(b)
    }
  })
  return element('listitem', children, { value, checked: item.checked ?? undefined })
}

export function markdownToLexical(md) {
  const tree = fromMarkdown(String(md || ''), { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] })
  return { root: element('root', tree.children.map(block).filter(Boolean)) }
}

/**
 * An MDX article file: the `export const meta = {…}` object (our own files, so the
 * literal is evaluated) and the Markdown after it.
 */
export function parseMdxArticle(source) {
  const src = String(source).replace(/^\uFEFF/, '')
  const start = src.indexOf('export const meta')
  if (start === -1) throw new Error('no `export const meta` found')
  const open = src.indexOf('{', start)
  let depth = 0
  let end = -1
  let quote = null
  for (let i = open; i < src.length; i++) {
    const ch = src[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = null
    } else if (ch === "'" || ch === '"' || ch === '`') quote = ch
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) { end = i; break }
  }
  if (end === -1) throw new Error('unterminated meta object')
  const meta = new Function(`return (${src.slice(open, end + 1)})`)()
  const body = src.slice(0, start) + src.slice(end + 1)
  return { meta, body }
}
