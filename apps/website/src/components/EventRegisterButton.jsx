'use client'

import { useEffect, useState } from 'react'
import Link from '@/components/HoverPrefetchLink.jsx'
import { api } from '@/lib/api.js'
import { isClosed, isSoldOutNow } from '@/lib/events.js'

// One request per event per page, however many buttons the page renders (the
// detail page has the sidebar and the mobile bar).
const pending = new Map()
function fetchAvailability(id) {
  if (!pending.has(id)) {
    pending.set(id, api.get(`/events/${id}/availability`).catch(() => null))
    // Let a later visit to the page ask again.
    setTimeout(() => pending.delete(id), 30_000)
  }
  return pending.get(id)
}

/**
 * Live open/full state for a gathering. The pages around it are prerendered
 * from events.json, so the JSON's `soldOut` and the registration deadline are
 * known statically, but whether the seats ran out only comes from the API —
 * which never says how many there are (see server routes/events.js).
 */
export function useAvailability(event) {
  const [state, setState] = useState(null)
  // The deadline is checked after mount, never during render: the prerendered
  // HTML was built at another moment, and comparing clocks there would make the
  // server and client markup disagree.
  const [pastDeadline, setPastDeadline] = useState(false)
  const [pastSoldOutAt, setPastSoldOutAt] = useState(false)
  useEffect(() => {
    let live = true
    setPastDeadline(isClosed({ closesAt: event.closesAt }))
    setPastSoldOutAt(isSoldOutNow({ soldOutAt: event.soldOutAt }))
    fetchAvailability(event.id).then((a) => live && setState(a))
    return () => {
      live = false
    }
  }, [event.id, event.closesAt, event.soldOutAt])

  const closed = pastDeadline || Boolean(state?.closed)
  const soldOut = event.soldOut || pastSoldOutAt || Boolean(state?.soldOut)
  return { closed, soldOut }
}

/** «ظرفیت محدود» while open. The real number is never shown. */
export function SeatsLeft({ event, style }) {
  const { closed, soldOut } = useAvailability(event)
  if (closed || soldOut) return null
  return (
    <span style={{ fontSize: 12.5, color: 'var(--red)', fontWeight: 700, ...style }}>
      ظرفیت بسیار محدود
    </span>
  )
}

/** The card's badge: red with the same wording as the button once sales are closed. */
export function EventStatusBadge({ event }) {
  const { closed, soldOut } = useAvailability(event)
  if (closed || soldOut) {
    return <span className="badge badge-fail">{closed ? 'ثبت‌نام بسته شده' : 'ظرفیت تکمیل شده'}</span>
  }
  return <span className="badge badge-gold">مشاهده و ثبت‌نام</span>
}

/** The register CTA, swapped for a disabled label once sales are closed. */
export default function EventRegisterButton({ event, label = 'ثبت‌نام در دورهمی', className = 'btn btn-gold', style }) {
  const { closed, soldOut } = useAvailability(event)

  if (closed || soldOut) {
    return (
      <button type="button" className={className} disabled style={{ ...style, opacity: 0.55, cursor: 'not-allowed' }}>
        {closed ? 'ثبت‌نام بسته شده' : 'ظرفیت تکمیل شده'}
      </button>
    )
  }
  return (
    <Link href={`/checkout?event=${event.id}`} className={className} style={style}>
      {label}
    </Link>
  )
}
