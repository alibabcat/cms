'use client'

import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  $getSelection, $isRangeSelection, $createParagraphNode, FORMAT_TEXT_COMMAND,
  SELECTION_CHANGE_COMMAND, COMMAND_PRIORITY_LOW,
} from 'lexical'
import { $setBlocksType } from '@lexical/selection'
import { $createHeadingNode, $createQuoteNode, $isHeadingNode, $isQuoteNode } from '@lexical/rich-text'
import { $isLinkNode } from '@lexical/link'
import { mergeRegister } from '@lexical/utils'
import { FiBold, FiItalic, FiUnderline, FiLink, FiCode } from 'react-icons/fi'
import { askLink } from './Toolbar.jsx'

const EMPTY = { bold: false, italic: false, underline: false, code: false, link: false, block: 'paragraph' }

/**
 * A small bar above selected text, as in Ghost and Medium: bold, italic, link, and the
 * block as a heading or quote. Shown only while text is selected inside the editor.
 */
export default function FloatingToolbar({ onError }) {
  const [editor] = useLexicalComposerContext()
  const [pos, setPos] = useState(null)
  const [active, setActive] = useState(EMPTY)

  const update = useCallback(() => {
    const selection = $getSelection()
    const native = window.getSelection()
    const root = editor.getRootElement()
    if (
      !$isRangeSelection(selection) || selection.isCollapsed() || !native || native.rangeCount === 0 ||
      !root || !root.contains(native.anchorNode) || selection.getTextContent().trim() === ''
    ) {
      setPos(null)
      return
    }
    const rect = native.getRangeAt(0).getBoundingClientRect()
    if (!rect.width && !rect.height) return setPos(null)
    setPos({ top: rect.top, left: rect.left + rect.width / 2 })

    const node = selection.anchor.getNode()
    const block = node.getTopLevelElement()
    const parent = node.getParent()
    setActive({
      bold: selection.hasFormat('bold'),
      italic: selection.hasFormat('italic'),
      underline: selection.hasFormat('underline'),
      code: selection.hasFormat('code'),
      link: $isLinkNode(parent) || $isLinkNode(node),
      block: $isHeadingNode(block) ? block.getTag() : $isQuoteNode(block) ? 'quote' : 'paragraph',
    })
  }, [editor])

  useEffect(() => mergeRegister(
    editor.registerUpdateListener(({ editorState }) => editorState.read(update)),
    editor.registerCommand(SELECTION_CHANGE_COMMAND, () => { update(); return false }, COMMAND_PRIORITY_LOW),
  ), [editor, update])

  // The selection moves on the screen when the page or the canvas scrolls.
  useEffect(() => {
    if (!pos) return
    const onScroll = () => editor.getEditorState().read(update)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', onScroll) }
  }, [editor, pos, update])

  if (!pos) return null

  const format = (f) => editor.dispatchCommand(FORMAT_TEXT_COMMAND, f)
  const setBlock = (tag) => editor.update(() => {
    const selection = $getSelection()
    if (!$isRangeSelection(selection)) return
    // A second press on the same kind of block turns it back into a paragraph.
    const create = tag === active.block ? () => $createParagraphNode()
      : tag === 'quote' ? () => $createQuoteNode() : () => $createHeadingNode(tag)
    $setBlocksType(selection, create)
  })

  const Btn = ({ on, title, onClick, children }) => (
    <button
      type="button"
      className={`ae-float-btn${on ? ' is-on' : ''}`}
      title={title}
      aria-label={title}
      aria-pressed={on}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )

  return createPortal(
    <div className="ae-float" role="toolbar" dir="rtl" style={{ top: pos.top, left: pos.left }}>
      <Btn on={active.block === 'h2'} title="تیتر بزرگ" onClick={() => setBlock('h2')}><b>H2</b></Btn>
      <Btn on={active.block === 'h3'} title="تیتر کوچک" onClick={() => setBlock('h3')}><b>H3</b></Btn>
      <Btn on={active.block === 'quote'} title="نقل قول" onClick={() => setBlock('quote')}><b>«»</b></Btn>
      <span className="ae-float-sep" />
      <Btn on={active.bold} title="پررنگ (Ctrl+B)" onClick={() => format('bold')}><FiBold /></Btn>
      <Btn on={active.italic} title="کج (Ctrl+I)" onClick={() => format('italic')}><FiItalic /></Btn>
      <Btn on={active.underline} title="زیرخط (Ctrl+U)" onClick={() => format('underline')}><FiUnderline /></Btn>
      <Btn on={active.code} title="کد" onClick={() => format('code')}><FiCode /></Btn>
      <span className="ae-float-sep" />
      <Btn on={active.link} title="لینک" onClick={() => askLink(editor, onError)}><FiLink /></Btn>
    </div>,
    document.body,
  )
}
