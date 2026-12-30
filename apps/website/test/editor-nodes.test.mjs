/**
 * src/admin/editor/nodes.js: the article editor's image and video nodes survive a save and
 * reload unchanged, and what the editor saves is what the site's renderer draws.
 *
 * Run: pnpm test (apps/website)
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createHeadlessEditor } from '@lexical/headless'
import { ARTICLE_NODES } from '../src/admin/editor/nodes.js'
import { renderLexical } from '../src/lib/lexical-render.mjs'

const image = { type: 'image', version: 1, src: '/uploads/a.png', alt: 'ع', width: 800, height: 450 }
const video = { type: 'video', version: 1, src: '/uploads/v.mp4', poster: '' }
const para = (text) => ({ type: 'paragraph', version: 1, direction: 'rtl', format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] })
const cell = (headerState, text) => ({ type: 'tablecell', version: 1, direction: 'rtl', format: '', indent: 0, headerState, colSpan: 1, rowSpan: 1, backgroundColor: null, children: [para(text)] })
const state = {
  root: {
    type: 'root', version: 1, direction: 'rtl', format: '', indent: 0,
    children: [
      para('سلام'),
      { type: 'table', version: 1, direction: 'rtl', format: '', indent: 0, children: [
        { type: 'tablerow', version: 1, direction: 'rtl', format: '', indent: 0, children: [cell(1, 'a')] },
        { type: 'tablerow', version: 1, direction: 'rtl', format: '', indent: 0, children: [cell(0, '1')] },
      ] },
      image,
      video,
    ],
  },
}

function roundTrip(input) {
  const editor = createHeadlessEditor({ nodes: ARTICLE_NODES, onError: (e) => { throw e } })
  editor.setEditorState(editor.parseEditorState(JSON.stringify(input)))
  return editor.getEditorState().toJSON()
}

test('image and video nodes keep their fields through a save and reload', () => {
  const out = roundTrip(state)
  const kinds = out.root.children.map((n) => n.type)
  assert.deepEqual(kinds, ['paragraph', 'table', 'image', 'video'])
  assert.deepEqual(out.root.children[2], image)
  assert.deepEqual(out.root.children[3], video)
})

test('what the editor saves, the site renders', () => {
  const out = roundTrip(state)
  const Image = (p) => React.createElement('img', { src: p.src, alt: p.alt, width: p.width, height: p.height })
  const Video = (p) => React.createElement('video', { src: p.src })
  const html = renderToStaticMarkup(renderLexical(out, { Image, Video }))
  assert.match(html, /<p>سلام<\/p>/)
  assert.match(html, /<th><p>a<\/p><\/th>/)
  assert.match(html, /<img src="\/uploads\/a.png" alt="ع" width="800" height="450"\/>/)
  assert.match(html, /<video src="\/uploads\/v.mp4"><\/video>/)
})
