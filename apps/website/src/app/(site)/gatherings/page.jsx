import { pageMetadata } from '@/lib/seo.js'
import { getAllEvents } from '@/lib/courses.js'
import { EventCard } from '@/components/Cards.jsx'
import { Reveal, RevealGroup } from '@/components/Reveal.jsx'

export const metadata = pageMetadata({
  title: 'دورهمی کیاوش',
  description:
    'دورهمی کیاوش؛ گردهمایی علاقه‌مندان به معامله‌گری و بازارهای مالی برای دیدار، گفت‌وگو، شنیدن صحبت‌های استاد کیاوش و آشنایی با افراد هم‌مسیر.',
  path: '/gatherings',
})

export default async function GatheringsPage() {
  const events = await getAllEvents()

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <h1>دورهمی کیاوش</h1>
          <p>فرصتی برای ارتباط، تجربه و آشنایی نزدیک‌تر با یک مسیر مشترک</p>
        </div>
      </section>
      <section className="section">
        <div className="container">
          {!events.length ? (
            <div className="empty">دورهمی بعدی به‌زودی اعلام می‌شود</div>
          ) : events.length === 1 ? (
            <Reveal className="max-w-2xl mx-auto">
              <EventCard event={events[0]} />
            </Reveal>
          ) : (
            <RevealGroup className="grid grid-3">
              {events.map((e) => <EventCard key={e.id} event={e} />)}
            </RevealGroup>
          )}
        </div>
      </section>
    </>
  )
}
