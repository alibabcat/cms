'use client'

import { useState } from 'react'
import { FiLink, FiCheck } from 'react-icons/fi'

/** Copies this profile's address, so it can be sent to someone (PRD: direct profile link). */
export default function CopyLinkButton({ className = 'btn btn-outline' }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    const url = window.location.href.split('#')[0]
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // Clipboard blocked (http, old browser): let the person copy it by hand.
      window.prompt('لینک پروفایل', url)
      return
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2200)
  }
  return (
    <button type="button" className={className} onClick={copy} aria-live="polite">
      {copied ? <FiCheck /> : <FiLink />} {copied ? 'لینک کپی شد' : 'کپی لینک پروفایل'}
    </button>
  )
}
