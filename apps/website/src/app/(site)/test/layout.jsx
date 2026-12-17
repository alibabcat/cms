// Everything under /test is a sandbox for drafts and demos, kept away from bots:
//  - noindex/nofollow here, for every page under /test (a page may repeat it);
//  - the same as an X-Robots-Tag header (next.config.mjs), for files and redirects;
//  - disallowed in app/robots.js and left out of app/sitemap.js;
//  - known crawlers get a 404 from proxy.js before the page renders;
//  - GA4 sends no page views (components/GoogleAnalytics.jsx).
export const metadata = {
  robots: {
    index: false,
    follow: false,
    nocache: true,
    noarchive: true,
    nosnippet: true,
    noimageindex: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
}

export default function TestLayout({ children }) {
  return children
}
