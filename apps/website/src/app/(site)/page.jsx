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

// Enamad (اینماد) ownership verification. Their crawler only checks the site
// root, so this belongs on the home page rather than the root layout. `other`
// is how the Metadata API emits an arbitrary <meta name=... content=...>.
export const metadata = {
  other: { enamad: '2605954' },
}

export default async function HomePage() {
  // The home page's «دوره‌های آموزشی»: courses only, not the other products.
  const courses = await getCourses({ limit: 3, type: 'educational' })
  const articles = getArticles({ limit: 3 })

  // The main call to action is the featured course (HomeEventCta still exists
  // for when a gathering takes that spot again).
  const featuredCourse = await getFeaturedCourse()

  return (
    <>
      <HomeHero featuredCourse={featuredCourse} />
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
