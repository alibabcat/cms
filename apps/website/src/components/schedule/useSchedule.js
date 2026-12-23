'use client'

import { useEffect, useState } from 'react'

/**
 * The scheduled events and a clock that ticks each second. The page renders with
 * the server's copy (`initial`); on mount it asks the API again, for a fresh list
 * and the server's own time. The countdown runs from that time, not the visitor's
 * clock, so a phone set wrong still counts right. `now` is null until mounted, so
 * the prerendered HTML and the first client render agree.
 */
export function useSchedule(initial) {
  const [data, setData] = useState(initial || { upcoming: [], past: [] })
  const [offset, setOffset] = useState(() => (initial?.now ? Date.parse(initial.now) - Date.now() : 0))
  const [now, setNow] = useState(null)

  useEffect(() => {
    let alive = true
    fetch('/api/schedule', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((fresh) => {
        if (!alive || !fresh) return
        setData(fresh)
        setOffset(Date.parse(fresh.now) - Date.now())
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const tick = () => setNow(Date.now() + offset)
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [offset])

  return { data, now }
}
