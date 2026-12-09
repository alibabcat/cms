import Link from '@/components/HoverPrefetchLink.jsx'
import { toman } from '@/lib/api.js'
import { formatEventDate, formatEventTimeRange, NEWCOMERS_NOTICE } from '@/lib/events.js'
import { Reveal } from '@/components/Reveal.jsx'
import EventRegisterButton, { SeatsLeft } from '@/components/EventRegisterButton.jsx'
import { FiArrowLeft, FiCalendar, FiCheck, FiClock, FiInfo, FiMapPin, FiStar, FiUsers } from 'react-icons/fi'
import Image from 'next/image'

/**
 * Full-width band on the home page pushing the next gathering — see
 * getFeaturedEvent() in lib/events.js. The highlights are that event's own
 * goals, so editing events.json is enough to re-point this section.
 */
export default function HomeEventCta({ event }) {
  if (!event) return null

  const date = formatEventDate(event.startsAt)
  const time = formatEventTimeRange(event)

  return (
    <section className="section course-cta-section">
      <div className="container">
        <Reveal className="course-cta">
          <div className="course-cta-body">
            <span className="course-cta-tag">
              <FiStar /> دورهمی بعدی کیاوش
            </span>

            <h2 className="course-cta-title">{event.title}</h2>
            <p className="course-cta-lead">{event.tagline || event.excerpt}</p>
            {event.newcomersOnly && (
              <div className="newcomers-notice">
                <FiInfo /> {NEWCOMERS_NOTICE}
              </div>
            )}

            <div className="course-cta-meta">
              {date && <span><FiCalendar /> {date}</span>}
              {time && <span><FiClock /> {time}</span>}
              {event.city && <span><FiMapPin /> {event.city}</span>}
              <span><FiUsers /> ظرفیت محدود</span>
            </div>

            {event.details.goals.length > 0 && (
              <ul className="course-cta-list">
                {event.details.goals.slice(0, 4).map((g) => (
                  <li key={g.title}><FiCheck /> {g.title}</li>
                ))}
              </ul>
            )}

            <div className="course-cta-actions">
              <div className="course-cta-price">
                {event.price > 0 ? (
                  <>
                    <strong>{toman(event.price)}</strong> <small>تومان</small>
                  </>
                ) : (
                  <strong>رایگان</strong>
                )}
                <div><SeatsLeft event={event} /></div>
              </div>

              <div className="course-cta-buttons">
                <EventRegisterButton event={event} label="همین حالا ثبت‌نام کن" />
                <Link href={`/gatherings/${event.slug}`} className="hero-link">
                  جزئیات دورهمی <FiArrowLeft style={{ verticalAlign: -2 }} />
                </Link>
              </div>
            </div>
          </div>

          <div className="course-cta-media">
            {event.image ? (
              <Image src={event.image} unoptimized={String(event.image).startsWith('http')} alt={event.title} fill sizes="(max-width: 960px) 100vw, 50vw" />
            ) : (
              <div className="course-thumb-fallback"><FiUsers /></div>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
