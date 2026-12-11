'use client'

import { Suspense, useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { captureAttribution } from '@/lib/attribution.js'
import { track } from '@/lib/track.js'
import { installSiteTracking, startPage, endPage } from '@/lib/site-tracking.js'

// Pages that are not the public site: the admin panel records no page views.
const UNTRACKED = /^\/(admin|api)(\/|$)/

/**
 * Remembers the UTM campaign a visitor arrived with, for the forms they fill later, and
 * records a `page_view` for every page they open: the first one, each in-site
 * navigation after it, and a change of the query string alone (a filter, a tab). The
 * view carries the campaign, so pages can be reported per UTM (/admin/page-report).
 * Clicks, forms, time on page, scroll and videos are recorded by lib/site-tracking.js.
 * Every visitor is counted.
 */
function Capture() {
  const pathname = usePathname()
  const search = useSearchParams()?.toString() || ''

  useEffect(() => {
    installSiteTracking()
  }, [])

  // Time and scroll are per page: a new query string is the same page read on.
  useEffect(() => {
    if (!pathname) return
    startPage(pathname)
    return () => endPage()
  }, [pathname])

  useEffect(() => {
    // Read the campaign first, so this view is already counted under it.
    captureAttribution()
    if (pathname && !UNTRACKED.test(pathname)) track('page_view', { path: pathname })
  }, [pathname, search])
  return null
}

// useSearchParams needs a Suspense boundary, or every page would render client-side only.
export default function AttributionCapture() {
  return (
    <Suspense fallback={null}>
      <Capture />
    </Suspense>
  )
}
