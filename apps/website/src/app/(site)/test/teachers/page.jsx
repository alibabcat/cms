// A demo of the «الان وقتشه» picker with every active teacher (مدرسین), not only one
// course's. Under /test, so it is kept out of Google like the rest of the sandbox:
// noindex here, /test disallowed in app/robots.js, left out of app/sitemap.js, and no
// GA4 page views (components/GoogleAnalytics.jsx).
import InstructorPicker from '@/components/instructors/InstructorPicker.jsx'
import { getAllInstructors } from '@/lib/instructors.js'
import { getSettings } from '@/lib/server-api.js'
import { parsePickerSettings } from '@/components/instructors/labels.js'

export const metadata = {
  title: 'مدرسین (آزمایشی)',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

// The picker needs a course: this stand-in has none on sale, so «ادامه فرایند ثبت‌نام»
// comes back here instead of starting a real registration.
const DEMO_COURSE = {
  id: 'test-demo',
  slug: 'test-demo',
  title: 'دموی انتخاب مدرس',
  buyUrl: '/test/teachers',
  soldOut: false,
}

export default async function TestTeachersPage() {
  const [instructors, settings] = await Promise.all([
    getAllInstructors().catch(() => []),
    getSettings().catch(() => ({})),
  ])
  const teachers = instructors.filter((i) => i.type === 'TEACHER')

  if (!teachers.length) {
    return (
      <div className="container" style={{ padding: '80px 0', textAlign: 'center' }}>
        <h1>مدرسین</h1>
        <p className="muted">مدرسی برای نمایش پیدا نشد.</p>
      </div>
    )
  }

  // The picker is a carousel modal now: a link to #instructors opens it.
  return (
    <div className="container" style={{ padding: '80px 0', textAlign: 'center' }}>
      <h1>مدرسین (آزمایشی)</h1>
      <a href="#instructors" className="btn btn-gold btn-matte" style={{ marginTop: 18 }}>مدرس خودت رو انتخاب کن</a>
      <InstructorPicker
        course={DEMO_COURSE}
        teachers={teachers}
        settings={parsePickerSettings(settings?.instructorPicker)}
      />
    </div>
  )
}
