'use client'

import { $insertNodes, $createParagraphNode, $getRoot, $isRootOrShadowRoot } from 'lexical'
import { $insertNodeToNearestRoot } from '@lexical/utils'
import { api } from '@/lib/api.js'
import { $createImageNode, $createVideoNode } from './nodes.js'

/** An image file's natural size, read in the browser before upload (0×0 if it can't be read). */
export function imageSize(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new window.Image()
    img.onload = () => { resolve({ width: img.naturalWidth, height: img.naturalHeight }); URL.revokeObjectURL(url) }
    img.onerror = () => { resolve({ width: 0, height: 0 }); URL.revokeObjectURL(url) }
    img.src = url
  })
}

/** Put a block node at the cursor (or at the end), with a paragraph after it to keep typing in. */
function insertBlock(editor, node) {
  editor.update(() => {
    try {
      $insertNodeToNearestRoot(node)
    } catch {
      const root = $getRoot()
      if ($isRootOrShadowRoot(root)) root.append(node, $createParagraphNode())
      else $insertNodes([node])
    }
  })
}

/** Upload an image to the bucket (via /api/uploads) and insert it. Asks for alt text. */
export async function uploadAndInsertImage(editor, file, { askAlt = true } = {}) {
  const size = await imageSize(file)
  const { url } = await api.upload(file)
  const alt = askAlt ? (window.prompt('متن جایگزین تصویر (برای نابینایان و گوگل):', '') || '') : ''
  insertBlock(editor, $createImageNode({ src: url, alt, ...size }))
}

/** Upload a video (and an optional poster image) and insert it. */
export async function uploadAndInsertVideo(editor, file, posterFile) {
  const { url } = await api.uploadMedia(file)
  const poster = posterFile ? (await api.upload(posterFile)).url : ''
  insertBlock(editor, $createVideoNode({ src: url, poster }))
}
