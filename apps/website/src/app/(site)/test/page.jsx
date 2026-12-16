// A sandbox for drafts (the پاندولیسم 3D landing is built here first). Kept out of
// Google: noindex here, disallowed in app/robots.js, left out of app/sitemap.js, and
// GA4 sends no page views for it (components/GoogleAnalytics.jsx).
export const metadata = {
  title: 'صفحه آزمایشی',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

export default function TestPage() {
  return (
    <section className="container" style={{ padding: '6rem 1rem', minHeight: '60vh' }}>
      <h1>صفحه آزمایشی</h1>
      <p>این صفحه برای آزمایش است و در گوگل نمایش داده نمی‌شود.</p>
    </section>
  )
}
