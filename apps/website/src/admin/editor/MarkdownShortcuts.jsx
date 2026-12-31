'use client'

import { useEffect } from 'react'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import {
  $getSelection, $isRangeSelection, $isTextNode, $isParagraphNode, $getNodeByKey,
} from 'lexical'
import { $createHeadingNode, $createQuoteNode } from '@lexical/rich-text'
import { $createListNode, $createListItemNode } from '@lexical/list'
import { $createHorizontalRuleNode } from '@lexical/react/LexicalHorizontalRuleNode'

// What a paragraph may start with, then a space: «## » makes a heading, and so on.
// Headings start at H2, since the article's title is its H1.
const RULES = [
  { re: /^(#{2,4}) $/, block: (m) => $createHeadingNode(`h${m[1].length}`) },
  { re: /^> $/, block: () => $createQuoteNode() },
  { re: /^[-*] $/, list: 'bullet' },
  { re: /^(1|۱)[.)] $/, list: 'number' },
  { re: /^(---|___) $/, rule: true },
]

/**
 * Ghost-style typing shortcuts for blocks: at the start of an empty-ish paragraph,
 * «## », «### », «> », «- », «1. » and «--- » turn it into a heading, quote, list or a
 * divider. Only on a space just typed, never on pasted or loaded text, and undo
 * (Ctrl+Z) brings the typed characters back.
 */
export default function MarkdownShortcuts() {
  const [editor] = useLexicalComposerContext()

  useEffect(() => editor.registerUpdateListener(({ tags, dirtyLeaves, editorState, prevEditorState }) => {
    if (tags.has('historic') || tags.has('paste') || dirtyLeaves.size !== 1) return

    let hit = null
    editorState.read(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection) || !selection.isCollapsed()) return
      const node = selection.anchor.getNode()
      if (!$isTextNode(node) || !dirtyLeaves.has(node.getKey())) return
      const parent = node.getParent()
      if (!$isParagraphNode(parent) || parent.getFirstChild() !== node) return

      const before = node.getTextContent().slice(0, selection.anchor.offset)
      // One character more than before: typed, not pasted.
      const prevLength = prevEditorState.read(() => $getNodeByKey(node.getKey())?.getTextContentSize() ?? 0)
      if (node.getTextContentSize() !== prevLength + 1) return

      for (const rule of RULES) {
        const m = before.match(rule.re)
        if (m) { hit = { rule, m, key: node.getKey(), length: before.length }; break }
      }
    })
    if (!hit) return

    editor.update(() => {
      const node = $getNodeByKey(hit.key)
      if (!$isTextNode(node)) return
      const paragraph = node.getParent()
      if (!$isParagraphNode(paragraph)) return
      node.spliceText(0, hit.length, '', true)

      if (hit.rule.rule) {
        const hr = $createHorizontalRuleNode()
        paragraph.insertBefore(hr)
        paragraph.selectStart()
        return
      }
      if (hit.rule.list) {
        const list = $createListNode(hit.rule.list)
        const item = $createListItemNode()
        item.append(...paragraph.getChildren())
        list.append(item)
        paragraph.replace(list)
        item.selectStart()
        return
      }
      const block = hit.rule.block(hit.m)
      block.append(...paragraph.getChildren())
      paragraph.replace(block)
      block.selectStart()
    })
  }), [editor])

  return null
}
