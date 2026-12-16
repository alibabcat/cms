import { pageMetadata } from '@/lib/seo.js'
import { getCourses } from '@/lib/courses.js'
import { CourseCard } from '@/components/Cards.jsx'
import { Reveal, RevealGroup } from '@/components/Reveal.jsx'

export const metadata = pageMetadata({
  title: 'دوره‌های آموزشی',
  description:
    'مسیر حرفه‌ای شدن در بازارهای مالی را از همین‌جا شروع کنید — دوره‌های فارکس، طلا، تحلیل تکنیکال و روانشناسی معامله‌گری موسسه کیاوش',
  path: '/courses',
})

/** One card centred, or a grid of three. */
function CourseList({ courses }) {
  if (courses.length === 1) {
    return (
      <Reveal className="max-w-2xl mx-auto">
        <CourseCard course={courses[0]} />
      </Reveal>
    )
  }
  return (
    <RevealGroup className="grid grid-3">
      {courses.map((c) => <CourseCard key={c.id} course={c} />)}
    </RevealGroup>
  )
}

export default async function CoursesPage() {
  // Educational products are the courses; the ERP's non-educational ones get
  // their own section below them.
  const all = await getCourses({ sort: 'oldest' })
  const courses = all.filter((c) => c.type === 'educational')
  const others = all.filter((c) => c.type === 'non_educational')

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <h1>دوره‌های آموزشی</h1>
          <p>مسیر حرفه‌ای شدن در بازارهای مالی را از همین‌جا شروع کنید</p>
        </div>
      </section>
      <section className="section">
        <div className="container">
          {courses.length ? <CourseList courses={courses} /> : <div className="empty">هنوز دوره‌ای منتشر نشده است</div>}
        </div>
      </section>
      {others.length > 0 && (
        <section className="section">
          <div className="container">
            <Reveal className="section-head">
              <h2>سایر محصولات و خدمات</h2>
              <div className="sub">برنامه‌ها و خدمات دیگر موسسه کیاوش</div>
            </Reveal>
            <CourseList courses={others} />
          </div>
        </section>
      )}
    </>
  )
}
