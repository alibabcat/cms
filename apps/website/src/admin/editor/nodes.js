/**
 * The article editor's nodes. Image and video are our own: each is one block holding an
 * uploaded file's /uploads/<name> address. Their saved JSON is what the site's renderer
 * (src/lib/lexical-render.mjs) reads, so keep the two in step.
 *
 * Plain JS (no JSX) so `node --test` can load it.
 */
import { createElement as h } from 'react'
import { DecoratorNode } from 'lexical'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { ListNode, ListItemNode } from '@lexical/list'
import { LinkNode, AutoLinkNode } from '@lexical/link'
import { TableNode, TableRowNode, TableCellNode } from '@lexical/table'
import { HorizontalRuleNode } from '@lexical/react/LexicalHorizontalRuleNode'

export class ImageNode extends DecoratorNode {
  static getType() { return 'image' }
  static clone(node) { return new ImageNode(node.__src, node.__alt, node.__width, node.__height, node.__key) }
  static importJSON(json) { return $createImageNode(json) }

  constructor(src = '', alt = '', width = 0, height = 0, key) {
    super(key)
    this.__src = src
    this.__alt = alt
    this.__width = width
    this.__height = height
  }

  exportJSON() {
    return { type: 'image', version: 1, src: this.__src, alt: this.__alt, width: this.__width, height: this.__height }
  }

  createDOM() {
    const div = document.createElement('div')
    div.className = 'article-editor-media'
    return div
  }
  updateDOM() { return false }
  isInline() { return false }

  exportDOM() {
    const img = document.createElement('img')
    img.setAttribute('src', this.__src)
    img.setAttribute('alt', this.__alt)
    return { element: img }
  }

  setAlt(alt) { this.getWritable().__alt = alt }

  decorate() {
    return h('img', { src: this.__src, alt: this.__alt, width: this.__width || undefined, height: this.__height || undefined, draggable: false })
  }
}

export function $createImageNode({ src = '', alt = '', width = 0, height = 0 } = {}) {
  return new ImageNode(String(src), String(alt || ''), Number(width) || 0, Number(height) || 0)
}
export const $isImageNode = (node) => node instanceof ImageNode

export class VideoNode extends DecoratorNode {
  static getType() { return 'video' }
  static clone(node) { return new VideoNode(node.__src, node.__poster, node.__key) }
  static importJSON(json) { return $createVideoNode(json) }

  constructor(src = '', poster = '', key) {
    super(key)
    this.__src = src
    this.__poster = poster
  }

  exportJSON() {
    return { type: 'video', version: 1, src: this.__src, poster: this.__poster }
  }

  createDOM() {
    const div = document.createElement('div')
    div.className = 'article-editor-media'
    return div
  }
  updateDOM() { return false }
  isInline() { return false }

  exportDOM() {
    const video = document.createElement('video')
    video.setAttribute('src', this.__src)
    if (this.__poster) video.setAttribute('poster', this.__poster)
    video.setAttribute('controls', '')
    return { element: video }
  }

  decorate() {
    return h('video', { src: this.__src, poster: this.__poster || undefined, controls: true, preload: 'metadata', playsInline: true })
  }
}

export function $createVideoNode({ src = '', poster = '' } = {}) {
  return new VideoNode(String(src), String(poster || ''))
}
export const $isVideoNode = (node) => node instanceof VideoNode

export const ARTICLE_NODES = [
  HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, AutoLinkNode,
  TableNode, TableRowNode, TableCellNode, HorizontalRuleNode, ImageNode, VideoNode,
]
