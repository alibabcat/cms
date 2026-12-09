'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export default function NavigationProgress() {
  const [progress, setProgress] = useState(0)
  const [visible, setVisible] = useState(false)
  const timers = useRef({})
  const active = useRef(false)
  const startHref = useRef('')
  const startedAt = useRef(0)

  const clearTimers = useCallback(() => {
    Object.values(timers.current).forEach((timer) => {
      clearInterval(timer)
      clearTimeout(timer)
    })
    timers.current = {}
  }, [])

  const complete = useCallback(() => {
    if (!active.current) return
    active.current = false
    clearTimers()

    const elapsed = Date.now() - startedAt.current
    const finish = () => {
      setProgress(100)
      timers.current.hide = setTimeout(() => {
        setVisible(false)
        setProgress(0)
      }, 320)
    }

    if (elapsed < 220) timers.current.finish = setTimeout(finish, 220 - elapsed)
    else finish()
  }, [clearTimers])

  const start = useCallback((fixedDuration = false) => {
    if (active.current) return
    clearTimers()
    active.current = true
    startHref.current = window.location.href
    startedAt.current = Date.now()
    setVisible(true)
    setProgress(12)

    timers.current.trickle = setInterval(() => {
      setProgress((value) => (value < 88 ? value + Math.max(0.8, (88 - value) * 0.06) : value))
      if (!fixedDuration && window.location.href !== startHref.current) complete()
    }, 120)
    timers.current.timeout = setTimeout(complete, fixedDuration ? 700 : 8000)
  }, [clearTimers, complete])

  useEffect(() => {
    const onClick = (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return

      const current = new URL(window.location.href)
      const target = new URL(anchor.href, current.href)
      if (target.origin !== current.origin) return
      if (target.pathname === current.pathname && target.search === current.search) {
        if (target.hash !== current.hash) return
        if (target.href === current.href) return
      }
      start(false)
    }
    const onPopState = () => start(true)

    document.addEventListener('click', onClick)
    window.addEventListener('popstate', onPopState)
    return () => {
      document.removeEventListener('click', onClick)
      window.removeEventListener('popstate', onPopState)
      clearTimers()
    }
  }, [clearTimers, start])

  return (
    <div className={`navigation-progress${visible ? ' is-visible' : ''}`} aria-hidden="true">
      <div className="navigation-progress-bar" style={{ width: `${progress}%` }} />
    </div>
  )
}
