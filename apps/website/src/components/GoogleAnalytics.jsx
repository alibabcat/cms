'use client'

import { Suspense, useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

// The GA4 measurement ID (G-XXXXXXXXXX). Inlined at build time through
// next.config.mjs `env`; without it nothing below renders and GA never loads.
export const GA_ID = process.env.NEXT_PUBLIC_GA_ID || ''

// The admin panel is not the public site (same rule as AttributionCapture), and
// /test is a sandbox kept out of Google entirely. Skipping their page_view alone
// is not enough: gtag.js still loads there, and GA4's enhanced measurement
// (scrolls, outbound clicks, site search) and session pings would count the
// visit. So GA is switched off on these paths with its own kill switch,
// window['ga-disable-<ID>'], which drops every hit while it is true.
const UNTRACKED = /^\/(admin|api|test)(\/|$)/

/** Name of the worker-side function that flips the kill switch (layout.jsx `forward`). */
export const GA_TOGGLE = 'kiaGaOff'

/**
 * The gtag scripts, for <head>. `type="text/partytown"` keeps the browser from
 * running them: Partytown picks them up and runs gtag.js in its web worker, off
 * the main thread. `send_page_view: false` because the worker cannot see the
 * App Router's client-side navigations; <GoogleAnalyticsPageViews> sends them.
 */
export function GoogleAnalyticsScripts() {
  if (!GA_ID) return null
  const id = JSON.stringify(GA_ID)
  // Runs in the Partytown worker, whose `location` mirrors the page's: a visit
  // that lands on /admin or /test starts with GA off. ${GA_TOGGLE} flips it on
  // in-site navigations (PageViews below), queued ahead of that page's page_view.
  const killSwitch =
    `window.${GA_TOGGLE}=function(off){window['ga-disable-'+${id}]=!!off};` +
    `window.${GA_TOGGLE}(new RegExp(${JSON.stringify(UNTRACKED.source)}).test(location.pathname));`
  return (
    <>
      <script
        type="text/partytown"
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`}
      />
      <script
        type="text/partytown"
        dangerouslySetInnerHTML={{
          __html: `${killSwitch}window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments)};gtag('js',new Date());gtag('config',${id},{send_page_view:false});`,
        }}
      />
    </>
  )
}

/**
 * Sends a GA4 `page_view` for the first page and every in-site navigation after
 * it, including a change of the query string alone. `window.gtag` on the main
 * thread is Partytown's forwarder (layout.jsx `forward`), so calls made before
 * the worker is up are queued, not lost.
 */
function PageViews() {
  const pathname = usePathname()
  const search = useSearchParams()?.toString() || ''

  useEffect(() => {
    if (!pathname) return
    const off = UNTRACKED.test(pathname)
    if (typeof window[GA_TOGGLE] === 'function') window[GA_TOGGLE](off)
    if (off || typeof window.gtag !== 'function') return
    window.gtag('event', 'page_view', {
      page_location: window.location.href,
      page_path: pathname + (search ? `?${search}` : ''),
      page_title: document.title,
    })
  }, [pathname, search])

  return null
}

export function GoogleAnalyticsPageViews() {
  if (!GA_ID) return null
  // useSearchParams needs a Suspense boundary, or it opts the whole tree out of
  // static rendering.
  return (
    <Suspense fallback={null}>
      <PageViews />
    </Suspense>
  )
}
