'use client'

import { useState } from 'react'

/**
 * <img> that swaps in `fallback` when the source fails to load.
 * Lets Server Components keep the fallback behaviour that used to live in an
 * inline onError handler (event handlers can't cross the server boundary).
 */
export default function ImageWithFallback({ fallback = null, ...props }) {
  const [failed, setFailed] = useState(false)
  if (failed) return fallback
  // eslint-disable-next-line jsx-a11y/alt-text
  return <img {...props} onError={() => setFailed(true)} />
}
