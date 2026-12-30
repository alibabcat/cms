/**
 * An article's body, saved by the /admin editor as Lexical editor state (JSON), as React.
 *
 * The image and video components are passed in, so the site can use next/image and its
 * own player while this file stays plain (no JSX, no `@/` imports) and runs under
 * `node --test`. Unknown node types are skipped; their text, if any, is kept.
 */
import { createElement as h, Fragment } from 'react'

const FALLBACK_WIDTH = 1200
const FALLBACK_HEIGHT = 675

/** Only web, mail and phone links, or a path on this site. Anything else: null. */
export function safeHref(url) {
  const u = String(url || '').trim()
  if (/^\/(?![/\\])/.test(u)) return u // not //host or /\host, which browsers treat alike
  if (/^(https?:|mailto:|tel:)/i.test(u)) return u
  return null
}

// Lexical's text format bits, applied innermost first (so bold ends up outermost).
const FORMATS = [
  [16, 'code'],
  [4, 's'],
  [8, 'u'],
  [2, 'em'],
  [1, 'strong'],
]

function renderText(node, key) {
  let out = node.text
  const format = Number(node.format) || 0
  for (const [bit, tag] of FORMATS) if (format & bit) out = h(tag, null, out)
  return h(Fragment, { key }, out)
}

function renderChildren(node, path, components) {
  if (!Array.isArray(node.children)) return null
  return node.children.map((child, i) => renderNode(child, `${path}.${i}`, components))
}

function renderNode(node, key, components) {
  if (!node || typeof node !== 'object') return null
  const kids = () => renderChildren(node, key, components)

  switch (node.type) {
    case 'text': return renderText(node, key)
    case 'linebreak': return h('br', { key })
    case 'paragraph': return h('p', { key }, kids())
    case 'heading': return h(['h2', 'h3', 'h4'].includes(node.tag) ? node.tag : 'h2', { key }, kids())
    case 'quote': return h('blockquote', { key }, kids())
    case 'list':
      return node.listType === 'number'
        ? h('ol', { key, start: node.start && node.start !== 1 ? node.start : undefined }, kids())
        : h('ul', { key }, kids())
    case 'listitem': return h('li', { key }, kids())
    case 'link':
    case 'autolink': {
      const href = safeHref(node.url)
      if (!href) return h(Fragment, { key }, kids())
      const external = /^https?:/i.test(href)
      return h('a', { key, href, ...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, kids())
    }
    case 'horizontalrule': return h('hr', { key })
    case 'table': return h('div', { key, className: 'table-wrap' }, h('table', null, h('tbody', null, kids())))
    case 'tablerow': return h('tr', { key }, kids())
    case 'tablecell': return h(node.headerState ? 'th' : 'td', { key }, kids())
    case 'image': {
      if (!node.src) return null
      const width = Number(node.width) > 0 ? Number(node.width) : FALLBACK_WIDTH
      const height = Number(node.height) > 0 ? Number(node.height) : FALLBACK_HEIGHT
      return h(components.Image, { key, src: node.src, alt: node.alt || '', width, height })
    }
    case 'video':
      if (!node.src) return null
      return h(components.Video, { key, src: node.src, poster: node.poster || '' })
    default:
      return Array.isArray(node.children) ? h(Fragment, { key }, kids()) : null
  }
}

/** The whole body, or null when there is none. */
export function renderLexical(state, components) {
  const root = state?.root
  if (!root || !Array.isArray(root.children)) return null
  return renderChildren(root, 'r', components)
}
