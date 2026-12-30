import { getSettings, getSchedule } from '@/lib/server-api.js'
import { pageMetadata, absoluteUrl, SITE_URL, SITE_NAME, DEFAULT_OG_IMAGE, DEFAULT_DESCRIPTION } from '@/lib/seo.js'
import JsonLd from '@/components/JsonLd.jsx'
import Link from '@/components/HoverPrefetchLink.jsx'
import { getCourses, getFeaturedCourse } from '@/lib/courses.js'
import { getArticles } from '@/lib/articles.js'
import { CourseCard, ArticleCard } from '@/components/Cards.jsx'
import { Reveal, RevealGroup } from '@/components/Reveal.jsx'
import HomeHero from '@/components/home/HomeHero.jsx'
import HomeCourseCta from '@/components/home/HomeCourseCta.jsx'
import HomeGatheringIntro from '@/components/home/HomeGatheringIntro.jsx'
import HomeServices from '@/components/home/HomeServices.jsx'
import HomeWhyUs from '@/components/home/HomeWhyUs.jsx'
import HomePath from '@/components/home/HomePath.jsx'
import HomeStats from '@/components/home/HomeStats.jsx'
import HomeTestimonials from '@/components/home/HomeTestimonials.jsx'
import HomeScheduleStrip from '@/components/home/HomeScheduleStrip.jsx'

// Enamad (اینماد) ownership verification. Their crawler only checks the site
// root, so this belongs on the home page rather than the root layout. `other`
// is how the Metadata API emits an arbitrary <meta name=... content=...>.
export async function generateMetadata() {
  const s = await getSettings()
  const siteName = s.siteName || SITE_NAME
  return {
    ...pageMetadata({
      // No `title`: the root layout's default («نام سایت | شعار») stays. The
      // description is set here even when it is the default: one this page
      // leaves undefined replaces the layout's, and the home page goes out without.
      description: s.metaDesc || DEFAULT_DESCRIPTION,
      path: '/',
      siteName,
      openGraph: { title: s.siteTagline ? `${siteName} | ${s.siteTagline}` : siteName },
    }),
    other: { enamad: '2605954' },
  }
}

/** The institute and the site, for the search engine's knowledge panel. */
function homeJsonLd(s) {
  const name = s.siteName || SITE_NAME
  return [
    {
      '@type': 'EducationalOrganization',
      '@id': `${SITE_URL}/#organization`,
      name,
      url: `${SITE_URL}/`,
      logo: absoluteUrl(s.logoUrl || DEFAULT_OG_IMAGE),
      description: s.metaDesc || DEFAULT_DESCRIPTION,
      email: s.email || undefined,
      telephone: s.phone || undefined,
      address: s.address ? { '@type': 'PostalAddress', streetAddress: s.address, addressCountry: 'IR' } : undefined,
      sameAs: [s.instagram, s.telegram].filter(Boolean),
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name,
      url: `${SITE_URL}/`,
      inLanguage: 'fa-IR',
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ]
}

export default async function HomePage() {
  // The home page's «دوره‌های آموزشی»: courses only, not the other products.
  const courses = await getCourses({ limit: 3, type: 'educational' })
  const articles = await getArticles({ limit: 3 })
  const settings = await getSettings()
  const schedule = await getSchedule()

  // The main call to action is the featured course (HomeEventCta still exists
  // for when a gathering takes that spot again).
  const featuredCourse = await getFeaturedCourse()

  return (
    <>
      <JsonLd data={homeJsonLd(settings)} />
      <HomeHero featuredCourse={featuredCourse} />
      <HomeScheduleStrip initial={schedule} />
      <HomeCourseCta course={featuredCourse} />
      <HomeGatheringIntro />
      <HomeServices />
      <HomeWhyUs />
      <HomePath />
      <HomeStats />

      {courses?.length > 0 && (
        <section className="section">
          <div className="container">
            <Reveal className="section-head">
              <h2>دوره‌های آموزشی</h2>
              <div className="sub">از اینجا مسیر حرفه‌ای‌ات را شروع کن</div>
            </Reveal>
            <RevealGroup className="grid grid-3">
              {courses.map((c) => <CourseCard key={c.id} course={c} />)}
            </RevealGroup>
            <Reveal className="mt-3" style={{ textAlign: 'center' }}>
              <Link href="/courses" className="btn btn-outline">مشاهده همه دوره‌ها</Link>
            </Reveal>
          </div>
        </section>
      )}

      <HomeTestimonials />

      {articles?.length > 0 && (
        <section className="section">
          <div className="container">
            <Reveal className="section-head">
              <h2>آخرین مقالات</h2>
              <div className="sub">دانش بازار را رایگان دریافت کنید</div>
            </Reveal>
            <RevealGroup className="grid grid-3">
              {articles.map((a) => <ArticleCard key={a.id} article={a} />)}
            </RevealGroup>
            <Reveal className="mt-3" style={{ textAlign: 'center' }}>
              <Link href="/articles" className="btn btn-outline">مشاهده همه مقالات</Link>
            </Reveal>
          </div>
        </section>
      )}
    </>
  )
}
