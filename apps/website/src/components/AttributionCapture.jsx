'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { captureAttribution } from '@/lib/attribution.js'
import { track } from '@/lib/track.js'

// Pages that are not the public site: the admin panel records no page views.
const UNTRACKED = /^\/(admin|api)(\/|$)/

/**
 * Remembers the UTM campaign a visitor arrived with, for the forms they fill later, and
 * records a `page_view` for every page they open, the first one and each in-site
 * navigation after it. The view carries the campaign, so pages can be reported per UTM
 * (/admin/page-report). Every visitor is counted.
 */
export default function AttributionCapture() {
  const pathname = usePathname()
  useEffect(() => {
    // Read the campaign first, so this view is already counted under it.
    captureAttribution()
    if (pathname && !UNTRACKED.test(pathname)) track('page_view')
  }, [pathname])
  return null
}
