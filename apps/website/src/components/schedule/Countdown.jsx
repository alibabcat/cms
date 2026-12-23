'use client'

import { splitLeft } from '@/lib/schedule.js'

const fa = (n) => n.toLocaleString('fa-IR', { minimumIntegerDigits: 2, useGrouping: false })

/** روز · ساعت · دقیقه · ثانیه until `target` (ISO). Blank boxes until the clock is known. */
export default function Countdown({ target, now, compact = false }) {
  const left = now == null ? null : splitLeft(Date.parse(target) - now)
  const units = [
    ['days', 'روز'],
    ['hours', 'ساعت'],
    ['minutes', 'دقیقه'],
    ['seconds', 'ثانیه'],
  ]
  return (
    <div className={`countdown${compact ? ' countdown-compact' : ''}`} role="timer" aria-live="off">
      {units.map(([key, label]) => (
        <div className="countdown-unit" key={key}>
          <span className="countdown-num">{left ? fa(left[key]) : '--'}</span>
          <span className="countdown-label">{label}</span>
        </div>
      ))}
    </div>
  )
}
