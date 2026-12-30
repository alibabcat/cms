'use client'

import { useEffect } from 'react'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin'
import { TablePlugin } from '@lexical/react/LexicalTablePlugin'
import { HorizontalRulePlugin } from '@lexical/react/LexicalHorizontalRulePlugin'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { COMMAND_PRIORITY_LOW, PASTE_COMMAND, DROP_COMMAND, DRAGOVER_COMMAND } from 'lexical'
import { safeHref } from '@/lib/lexical-render.mjs'
import { ARTICLE_NODES } from './nodes.js'
import Toolbar from './Toolbar.jsx'
import { uploadAndInsertImage } from './media.js'
import './editor.css'

const theme = {
  paragraph: 'ae-p',
  quote: 'ae-quote',
  heading: { h2: 'ae-h2', h3: 'ae-h3', h4: 'ae-h4' },
  list: { ul: 'ae-ul', ol: 'ae-ol', listitem: 'ae-li', nested: { listitem: 'ae-li-nested' } },
  link: 'ae-link',
  table: 'ae-table',
  tableCell: 'ae-td',
  tableCellHeader: 'ae-th',
  text: { bold: 'ae-bold', italic: 'ae-italic', underline: 'ae-underline', strikethrough: 'ae-strike', code: 'ae-code', underlineStrikethrough: 'ae-underline-strike' },
}

const imageFiles = (list) => [...(list || [])].filter((f) => /^image\//.test(f.type))

/** Pasted or dropped image files are uploaded and inserted instead of pasted as data. */
function ImagePastePlugin({ onError }) {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    const upload = (files) => {
      files.reduce((p, f) => p.then(() => uploadAndInsertImage(editor, f, { askAlt: false })), Promise.resolve())
        .catch((e) => onError?.(e.message))
    }
    const offPaste = editor.registerCommand(PASTE_COMMAND, (event) => {
      const files = imageFiles(event?.clipboardData?.files)
      if (!files.length) return false
      event.preventDefault()
      upload(files)
      return true
    }, COMMAND_PRIORITY_LOW)
    const offDrop = editor.registerCommand(DROP_COMMAND, (event) => {
      const files = imageFiles(event?.dataTransfer?.files)
      if (!files.length) return false
      event.preventDefault()
      upload(files)
      return true
    }, COMMAND_PRIORITY_LOW)
    const offOver = editor.registerCommand(DRAGOVER_COMMAND, (event) => {
      if (![...(event?.dataTransfer?.types || [])].includes('Files')) return false
      event.preventDefault()
      return true
    }, COMMAND_PRIORITY_LOW)
    return () => { offPaste(); offDrop(); offOver() }
  }, [editor, onError])
  return null
}

/**
 * The article body editor. `initialJson` is a saved Lexical state (or null for a new
 * article); `onChange` gets the state as JSON on every edit.
 */
export default function ArticleEditor({ initialJson, onChange, onError }) {
  const initialConfig = {
    namespace: 'article',
    nodes: ARTICLE_NODES,
    theme,
    editorState: initialJson ? JSON.stringify(initialJson) : undefined,
    onError: (e) => { console.error(e); onError?.(e.message) },
  }

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <div className="article-editor" dir="rtl">
        <Toolbar onError={onError} />
        <div className="article-editor-body">
          <RichTextPlugin
            contentEditable={<ContentEditable className="article-editor-input" aria-label="متن مقاله" />}
            placeholder={<div className="article-editor-placeholder">متن مقاله را اینجا بنویسید… (تصویر را می‌توانید بچسبانید یا بکشید)</div>}
            ErrorBoundary={LexicalErrorBoundary}
          />
        </div>
        <HistoryPlugin />
        <ListPlugin />
        <LinkPlugin validateUrl={(url) => !!safeHref(url)} />
        <TablePlugin />
        <HorizontalRulePlugin />
        <ImagePastePlugin onError={onError} />
        <OnChangePlugin ignoreSelectionChange onChange={(state) => onChange?.(state.toJSON())} />
      </div>
    </LexicalComposer>
  )
}
