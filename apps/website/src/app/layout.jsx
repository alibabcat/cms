import Script from 'next/script'
import PersianValidation from '@/components/PersianValidation.jsx'
import NavigationProgress from '@/components/NavigationProgress.jsx'
import AttributionCapture from '@/components/AttributionCapture.jsx'
import { Partytown } from '@qwik.dev/partytown/react'
import { GoogleAnalyticsScripts, GoogleAnalyticsPageViews } from '@/components/GoogleAnalytics.jsx'
import ConsentBanner from '@/components/ConsentBanner.jsx'
import { GA_ID, GA_TOGGLE } from '@/lib/ga.js'
import localFont from 'next/font/local'
import './globals.css'
import { getSettings } from '@/lib/server-api'
import { indexingEnabled, DEFAULT_DESCRIPTION } from '@/lib/seo.js'

// Self-hosted rather than next/font/google: the Docker build has no route to
// fonts.googleapis.com, and fetching it there failed the build. This is the
// upstream variable font, so one file covers every weight the design uses
// across both the Arabic and Latin glyphs.
const vazirmatn = localFont({
  src: './fonts/Vazirmatn-Variable.woff2',
  weight: '300 900',
  variable: '--font-vazirmatn',
  display: 'swap',
})

// Public origin the site is served from; used to absolutize OG/Twitter images.
const SITE_URL = process.env.SITE_URL || 'http://localhost:4630'

const FALLBACK_TITLE = 'موسسه آموزشی کیاوش | مهندسی ذهن یک معامله‌گر برنده'

export async function generateMetadata() {
  const s = await getSettings()
  const siteName = s.siteName || 'موسسه آموزشی کیاوش'
  return {
    // Course/article OG images come from the DB as site-relative paths
    // (e.g. /uploads/x.png). Social crawlers need absolute URLs, so give
    // Next a base to resolve them against.
    metadataBase: new URL(SITE_URL),
    // Indexed, unless this server sets SITE_NOINDEX=true (lib/seo.js), which also
    // makes app/robots.js block the crawl. Private pages (admin, checkout, payment,
    // login) set their own noindex.
    robots: indexingEnabled() ? { index: true, follow: true } : { index: false, follow: false },
    title: {
      default: s.siteTagline ? `${siteName} | ${s.siteTagline}` : FALLBACK_TITLE,
      template: `%s | ${siteName}`,
    },
    description: s.metaDesc || DEFAULT_DESCRIPTION,
    keywords: s.metaKeywords || undefined,
    icons: s.faviconUrl ? { icon: s.faviconUrl } : undefined,
    openGraph: {
      siteName,
      locale: 'fa_IR',
      type: 'website',
    },
  }
}

// `data-scroll-behavior="smooth"`: globals.css sets `scroll-behavior: smooth`
// on <html>. Next 15 silently suppressed it during route transitions; from
// Next 16 the router only jumps instantly to the top with this opt-in present.
export default function RootLayout({ children }) {
  return (
    <html
      lang="fa"
      dir="rtl"
      data-theme="dark"
      data-scroll-behavior="smooth"
      className={vazirmatn.variable}
      suppressHydrationWarning
    >
      {GA_ID && (
        <head>
          {/* Partytown runs Google Analytics in a web worker, off the main thread.
              Its library is copied to public/~partytown by the dev/build scripts.
              `forward` gives the main thread a queued window.gtag that relays
              into the worker, and the GA_TOGGLE that turns GA off on /admin
              and /test (components/GoogleAnalytics.jsx). */}
          <Partytown lib="/~partytown/" forward={['dataLayer.push', 'gtag', GA_TOGGLE]} />
          <GoogleAnalyticsScripts />
        </head>
      )}
      <body>
        {/* Applies the saved theme before first paint so the dark/light choice
            does not flash. Loaded as an external script (not inline) from
            public/ — React 19 warns about <script> tags rendered as React
            children during client-side re-renders (e.g. streamed not-found
            pages in dev), but the warning is dev-only and harmless: the script
            already ran from the server HTML before hydration. */}
        <Script src="/theme-bootstrap.js" strategy="beforeInteractive" />
        {/* <Reveal> prerenders its children at opacity 0 and only reveals them
            once Framer Motion hydrates. With scripting off that never happens,
            so show everything instead of an empty page. */}
        <noscript>
          <style>{'[data-reveal]{opacity:1!important;transform:none!important}'}</style>
        </noscript>
        {/* Persian text for the browser's own form-validation bubbles. */}
        <PersianValidation />
        <NavigationProgress />
        <AttributionCapture />
        <GoogleAnalyticsPageViews />
        {children}
        <ConsentBanner />
      </body>
    </html>
  )
}
