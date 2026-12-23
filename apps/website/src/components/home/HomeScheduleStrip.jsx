'use client'

import Link from '@/components/HoverPrefetchLink.jsx'
import { FiArrowLeft } from 'react-icons/fi'
import { formatFa, phaseAt } from '@/lib/schedule.js'
import { useSchedule } from '@/components/schedule/useSchedule.js'
import Countdown from '@/components/schedule/Countdown.jsx'

/** The next scheduled event and its countdown, on the home page. Hidden when none is coming. */
export default function HomeScheduleStrip({ initial }) {
  const { data, now } = useSchedule(initial)
  const next = (now == null ? data.upcoming : data.upcoming.filter((e) => phaseAt(e, now) !== 'past'))[0]
  if (!next) return null
  const live = (now == null ? next.phase : phaseAt(next, now)) === 'live'

  return (
    <section className="schedule-strip">
      <div className="container schedule-strip-inner">
        <div className="schedule-strip-text">
          <span className="schedule-strip-kicker">{live ? 'هم‌اکنون' : 'رویداد پیش‌رو'}</span>
          <strong>{next.title}</strong>
          <span className="muted">{formatFa(next.startsAt)}</span>
        </div>
        {live ? (
          <div className="schedule-live"><span className="schedule-live-dot" /> در حال برگزاری</div>
        ) : (
          <Countdown target={next.startsAt} now={now} compact />
        )}
        <Link href="/events" className="btn btn-gold btn-sm">
          جزئیات رویداد <FiArrowLeft />
        </Link>
      </div>
    </section>
  )
}
