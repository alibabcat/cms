'use client'

import { useEffect, useState } from 'react'
import { FiCheck, FiCopy, FiPhoneCall } from 'react-icons/fi'

export const CONSULT_PHONE = '09912150316'

/**
 * Single "تماس با مشاور" button wired to `tel:` with an integrated "کپی شماره"
 * section inside the same button that copies the number and shows "کپی شد"
 * without displaying the digits on screen.
 */
export default function ConsultButton({
  fullWidth = false,
  size = 'md',
  style,
  buttonStyle,
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(CONSULT_PHONE)
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = CONSULT_PHONE
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
      } catch {
        return
      }
    }
    setCopied(true)
  }

  return (
    <div
      className={`consult-btn${size === 'sm' ? ' is-sm' : ''}${copied ? ' is-copied' : ''}`}
      style={{ width: fullWidth ? '100%' : undefined, ...style }}
    >
      <a
        href={`tel:${CONSULT_PHONE}`}
        className="consult-btn-call"
        style={buttonStyle}
        aria-label="تماس با مشاور"
      >
        <FiPhoneCall />
        <span>تماس با مشاور</span>
      </a>

      <button
        type="button"
        onClick={handleCopy}
        className="consult-btn-copy"
        aria-label="کپی شماره تماس مشاور"
        title="کپی شماره تماس مشاور"
      >
        {copied ? (
          <>
            <FiCheck />
            <span>کپی شد</span>
          </>
        ) : (
          <>
            <FiCopy />
            <span>کپی شماره</span>
          </>
        )}
      </button>
    </div>
  )
}
