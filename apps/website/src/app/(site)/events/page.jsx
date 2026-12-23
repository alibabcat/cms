import { pageMetadata } from '@/lib/seo.js'
import { getSchedule } from '@/lib/server-api.js'
import EventsScheduleView from '@/components/schedule/EventsScheduleView.jsx'

export const metadata = pageMetadata({
  title: 'رویدادهای پیش‌رو',
  description: 'زمان‌بندی لایوها، وبینارها و رویدادهای پیش‌روی کیاوش، با شمارش معکوس و لینک ورود.',
  path: '/events',
})

export default async function EventsPage() {
  const schedule = await getSchedule()
  return (
    <>
      <section className="page-hero">
        <div className="container">
          <h1>رویدادهای پیش‌رو</h1>
          <p>لایوها، وبینارها و برنامه‌های پیش‌روی کیاوش</p>
        </div>
      </section>
      <section className="section">
        <div className="container" style={{ maxWidth: 860 }}>
          <EventsScheduleView initial={schedule} />
        </div>
      </section>
    </>
  )
}
