import Header from '@/components/Header.jsx'
import Footer from '@/components/Footer.jsx'
import { getFeaturedCourse } from '@/lib/courses.js'
import { getSettings } from '@/lib/server-api.js'

// Courses come from the ERP, so these pages render per request: a page built
// in Docker, where the ERP is out of reach, would otherwise go out with no
// courses. The ERP list itself sits in Next's data cache for a minute (or until
// POST /revalidate), and stays there while the ERP is down (lib/courses.js).
export const dynamic = 'force-dynamic'

export default async function SiteLayout({ children }) {
  const [featuredCourse, settings] = await Promise.all([getFeaturedCourse(), getSettings()])
  return (
    <>
      <Header ctaHref={featuredCourse ? `/courses/${featuredCourse.slug}` : '/courses'} />
      <main>{children}</main>
      <Footer enamadUrl={settings.enamadUrl} zibalTrustUrl={settings.zibalTrustUrl} />
    </>
  )
}
