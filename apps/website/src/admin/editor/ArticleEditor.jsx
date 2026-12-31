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
import { COMMAND_PRIORITY_LOW, PASTE_COMMAND, DROP_COMMAND, DRAGOVER_COMMAND, $getRoot, $createParagraphNode } from 'lexical'
import { $generateNodesFromDOM } from '@lexical/html'
import { safeHref } from '@/lib/lexical-render.mjs'
import { ARTICLE_NODES } from './nodes.js'
import Toolbar from './Toolbar.jsx'
import FloatingToolbar from './FloatingToolbar.jsx'
import MarkdownShortcuts from './MarkdownShortcuts.jsx'
import { uploadAndInsertImage } from './media.js'
import './editor.css'

/** Words in a text, for the count in the editor's top bar. */
export const countWords = (text) => (text.match(/[\p{L}\p{N}]+/gu) || []).length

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

/** An article saved with the old HTML text box, as editor content. */
function fromHtml(html) {
  return (editor) => {
    const dom = new DOMParser().parseFromString(html, 'text/html')
    const nodes = $generateNodesFromDOM(editor, dom)
    const root = $getRoot()
    root.clear()
    // Loose inline nodes (text outside any <p>) need a paragraph to live in.
    let para = null
    for (const node of nodes) {
      if (node.isInline?.()) {
        if (!para) { para = $createParagraphNode(); root.append(para) }
        para.append(node)
      } else {
        para = null
        root.append(node)
      }
    }
  }
}

/** Sends the loaded state once (Lexical's change listener skips the first load). */
function EmitOnLoadPlugin({ onChange }) {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    onChange?.(editor.getEditorState().toJSON())
    // Once, for the article that was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])
  return null
}

/** Reports the body's word count on load and after each edit. */
function WordCountPlugin({ onWords }) {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    const report = (state) => state.read(() => onWords(countWords($getRoot().getTextContent())))
    report(editor.getEditorState())
    return editor.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size || dirtyLeaves.size) report(editorState)
    })
  }, [editor, onWords])
  return null
}

/**
 * The article body editor. `initialJson` is a saved Lexical state (or null for a new
 * article); `initialHtml` is used only when there is no state yet (an article from the
 * old HTML text box). `onChange` gets the state as JSON on every edit, and once on load
 * for an old HTML article, so saving it untouched still stores it in the new form.
 * `onWords` gets the body's word count on load and on every edit.
 */
export default function ArticleEditor({ initialJson, initialHtml, onChange, onError, onWords, placeholder }) {
  const initialConfig = {
    namespace: 'article',
    nodes: ARTICLE_NODES,
    theme,
    editorState: initialJson ? JSON.stringify(initialJson) : initialHtml ? fromHtml(initialHtml) : undefined,
    onError: (e) => { console.error(e); onError?.(e.message) },
  }

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <div className="article-editor" dir="rtl">
        <Toolbar onError={onError} />
        <div className="article-editor-body">
          <RichTextPlugin
            contentEditable={<ContentEditable className="article-editor-input" aria-label="متن مقاله" />}
            placeholder={<div className="article-editor-placeholder">{placeholder || 'متن مقاله را اینجا بنویسید… (تصویر را می‌توانید بچسبانید یا بکشید)'}</div>}
            ErrorBoundary={LexicalErrorBoundary}
          />
        </div>
        <HistoryPlugin />
        <ListPlugin />
        <LinkPlugin validateUrl={(url) => !!safeHref(url)} />
        <TablePlugin />
        <HorizontalRulePlugin />
        <MarkdownShortcuts />
        <FloatingToolbar onError={onError} />
        <ImagePastePlugin onError={onError} />
        {!initialJson && initialHtml && <EmitOnLoadPlugin onChange={onChange} />}
        {onWords && <WordCountPlugin onWords={onWords} />}
        <OnChangePlugin ignoreSelectionChange onChange={(state) => onChange?.(state.toJSON())} />
      </div>
    </LexicalComposer>
  )
}
