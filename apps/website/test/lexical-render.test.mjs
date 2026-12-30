/**
 * src/lib/lexical-render.mjs: an article's Lexical editor state as React, with the
 * image and video components passed in (next/image and the video player on the site).
 *
 * Run: pnpm test (apps/website)
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { renderLexical, safeHref } from '../src/lib/lexical-render.mjs'

const Image = (p) => React.createElement('img', { 'data-w': p.width, 'data-h': p.height, src: p.src, alt: p.alt })
const Video = (p) => React.createElement('video', { src: p.src, poster: p.poster })
const html = (children) => renderToStaticMarkup(renderLexical({ root: { type: 'root', children } }, { Image, Video }))
const t = (text, format = 0) => ({ type: 'text', text, format })

test('text formats nest', () => {
  assert.equal(html([{ type: 'paragraph', children: [t('x', 3)] }]), '<p><strong><em>x</em></strong></p>')
  assert.equal(html([{ type: 'paragraph', children: [t('c', 16)] }]), '<p><code>c</code></p>')
})

test('headings are limited to h2-h4', () => {
  assert.equal(html([{ type: 'heading', tag: 'h3', children: [t('a')] }]), '<h3>a</h3>')
  assert.equal(html([{ type: 'heading', tag: 'h1', children: [t('a')] }]), '<h2>a</h2>')
})

test('unsafe link loses its href', () => {
  assert.equal(html([{ type: 'paragraph', children: [{ type: 'link', url: 'javascript:alert(1)', children: [t('a')] }] }]), '<p>a</p>')
  assert.equal(safeHref('//evil.example'), null)
  assert.equal(safeHref('/courses'), '/courses')
  assert.equal(safeHref('/\\evil.example'), null) // browsers read /\ as //
  assert.equal(safeHref('mailto:a@b.ir'), 'mailto:a@b.ir')
  assert.match(html([{ type: 'paragraph', children: [{ type: 'link', url: 'https://x.ir', children: [t('a')] }] }]), /<a href="https:\/\/x.ir" target="_blank" rel="noopener noreferrer">a<\/a>/)
  assert.equal(html([{ type: 'paragraph', children: [{ type: 'link', url: '/articles', children: [t('a')] }] }]), '<p><a href="/articles">a</a></p>')
})

test('lists, quote, rule and line break', () => {
  assert.equal(
    html([{ type: 'list', listType: 'number', start: 3, children: [{ type: 'listitem', children: [t('a'), { type: 'linebreak' }, t('b')] }] }]),
    '<ol start="3"><li>a<br/>b</li></ol>',
  )
  assert.equal(html([{ type: 'list', listType: 'bullet', children: [] }]), '<ul></ul>')
  assert.equal(html([{ type: 'quote', children: [t('q')] }, { type: 'horizontalrule' }]), '<blockquote>q</blockquote><hr/>')
})

test('image without size gets fallback', () => {
  assert.match(html([{ type: 'image', src: '/uploads/a.png', alt: 'ع' }]), /data-w="1200" data-h="675"/)
  assert.match(html([{ type: 'image', src: '/uploads/a.png', alt: 'ع', width: 800, height: 450 }]), /data-w="800" data-h="450"/)
})

test('table header row uses th', () => {
  const out = html([{ type: 'table', children: [
    { type: 'tablerow', children: [{ type: 'tablecell', headerState: 1, children: [] }] },
    { type: 'tablerow', children: [{ type: 'tablecell', headerState: 0, children: [{ type: 'paragraph', children: [t('1')] }] }] },
  ] }])
  assert.equal(out, '<div class="table-wrap"><table><tbody><tr><th></th></tr><tr><td><p>1</p></td></tr></tbody></table></div>')
})

test('unknown nodes are skipped, null state renders nothing', () => {
  assert.equal(html([{ type: 'mystery', children: [t('k')] }, { type: 'blob' }]), 'k')
  assert.equal(renderLexical(null, { Image, Video }), null)
  assert.equal(renderLexical({ root: null }, { Image, Video }), null)
})

test('video passes poster', () => {
  assert.equal(html([{ type: 'video', src: '/uploads/v.mp4', poster: '/uploads/p.jpg' }]), '<video src="/uploads/v.mp4" poster="/uploads/p.jpg"></video>')
})
