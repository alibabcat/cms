'use client'

import { useRef, useState } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { $getSelection, $isRangeSelection, $createParagraphNode, FORMAT_TEXT_COMMAND, UNDO_COMMAND, REDO_COMMAND } from 'lexical'
import { $setBlocksType } from '@lexical/selection'
import { $createHeadingNode, $createQuoteNode } from '@lexical/rich-text'
import { INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND } from '@lexical/list'
import { TOGGLE_LINK_COMMAND } from '@lexical/link'
import { INSERT_TABLE_COMMAND } from '@lexical/table'
import { INSERT_HORIZONTAL_RULE_COMMAND } from '@lexical/react/LexicalHorizontalRuleNode'
import {
  FiBold, FiItalic, FiUnderline, FiCode, FiList, FiLink, FiImage, FiFilm,
  FiCornerUpLeft, FiCornerUpRight, FiMinus, FiGrid, FiType,
} from 'react-icons/fi'
import { safeHref } from '@/lib/lexical-render.mjs'
import { uploadAndInsertImage, uploadAndInsertVideo } from './media.js'

function Btn({ title, onClick, children, disabled }) {
  return (
    <button type="button" className="article-editor-btn" title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}

/** Asks for an address and links the selection to it; an empty answer removes the link. */
export function askLink(editor, onError) {
  const url = window.prompt('آدرس لینک (https://… یا /courses):', 'https://')
  if (url === null) return
  if (url.trim() === '') return editor.dispatchCommand(TOGGLE_LINK_COMMAND, null)
  if (!safeHref(url)) return onError?.('آدرس لینک معتبر نیست')
  editor.dispatchCommand(TOGGLE_LINK_COMMAND, url.trim())
}

export default function Toolbar({ onError }) {
  const [editor] = useLexicalComposerContext()
  const [busy, setBusy] = useState('')
  // A chosen video waits here while the poster is picked (or skipped) with real clicks.
  const [pendingVideo, setPendingVideo] = useState(null)
  const imageInput = useRef(null)
  const videoInput = useRef(null)
  const posterInput = useRef(null)

  const setBlock = (create) => editor.update(() => {
    const selection = $getSelection()
    if ($isRangeSelection(selection)) $setBlocksType(selection, create)
  })
  const format = (f) => editor.dispatchCommand(FORMAT_TEXT_COMMAND, f)

  const link = () => askLink(editor, onError)

  async function run(label, fn) {
    setBusy(label)
    try { await fn() } catch (e) { onError?.(e.message) } finally { setBusy('') }
  }

  function insertVideo(poster) {
    const file = pendingVideo
    setPendingVideo(null)
    if (file) run('در حال بارگذاری ویدئو…', () => uploadAndInsertVideo(editor, file, poster))
  }

  return (
    <div className="article-editor-toolbar" role="toolbar">
      <Btn title="پاراگراف" onClick={() => setBlock(() => $createParagraphNode())}><FiType /></Btn>
      <Btn title="تیتر ۲" onClick={() => setBlock(() => $createHeadingNode('h2'))}><b>H2</b></Btn>
      <Btn title="تیتر ۳" onClick={() => setBlock(() => $createHeadingNode('h3'))}><b>H3</b></Btn>
      <span className="article-editor-sep" />
      <Btn title="پررنگ" onClick={() => format('bold')}><FiBold /></Btn>
      <Btn title="کج" onClick={() => format('italic')}><FiItalic /></Btn>
      <Btn title="زیرخط" onClick={() => format('underline')}><FiUnderline /></Btn>
      <Btn title="خط‌خورده" onClick={() => format('strikethrough')}><s>S</s></Btn>
      <Btn title="کد" onClick={() => format('code')}><FiCode /></Btn>
      <span className="article-editor-sep" />
      <Btn title="فهرست نقطه‌ای" onClick={() => editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)}><FiList /></Btn>
      <Btn title="فهرست شماره‌دار" onClick={() => editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined)}><b>۱.</b></Btn>
      <Btn title="نقل قول" onClick={() => setBlock(() => $createQuoteNode())}><b>«»</b></Btn>
      <Btn title="لینک" onClick={link}><FiLink /></Btn>
      <Btn title="جدول" onClick={() => editor.dispatchCommand(INSERT_TABLE_COMMAND, { rows: '3', columns: '3', includeHeaders: { rows: true, columns: false } })}><FiGrid /></Btn>
      <Btn title="خط جداکننده" onClick={() => editor.dispatchCommand(INSERT_HORIZONTAL_RULE_COMMAND, undefined)}><FiMinus /></Btn>
      <span className="article-editor-sep" />
      <Btn title="تصویر" disabled={!!busy} onClick={() => imageInput.current?.click()}><FiImage /></Btn>
      <Btn title="ویدئو" disabled={!!busy || !!pendingVideo} onClick={() => videoInput.current?.click()}><FiFilm /></Btn>
      <span className="article-editor-sep" />
      <Btn title="واگرد" onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}><FiCornerUpRight /></Btn>
      <Btn title="ازنو" onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}><FiCornerUpLeft /></Btn>
      {busy && <span className="article-editor-busy">{busy}</span>}
      {pendingVideo && (
        <span className="article-editor-pending">
          <span>ویدئو: {pendingVideo.name}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => posterInput.current?.click()}>انتخاب پوستر</button>
          <button type="button" className="btn btn-gold btn-sm" onClick={() => insertVideo(null)}>درج بدون پوستر</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setPendingVideo(null)}>انصراف</button>
        </span>
      )}

      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) run('در حال بارگذاری تصویر…', () => uploadAndInsertImage(editor, file))
        }}
      />
      <input
        ref={videoInput}
        type="file"
        accept="video/mp4,video/webm,.mp4,.webm"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) setPendingVideo(file)
        }}
      />
      <input
        ref={posterInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) insertVideo(file)
        }}
      />
    </div>
  )
}
