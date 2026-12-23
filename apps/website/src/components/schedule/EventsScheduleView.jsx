'use client'

import { useState } from 'react'
import { FiCalendar, FiExternalLink, FiArrowLeft, FiChevronDown } from 'react-icons/fi'
import { formatFa, phaseAt, isExternal } from '@/lib/schedule.js'
import { useSchedule } from './useSchedule.js'
import Countdown from './Countdown.jsx'

function EventLink({ event, live }) {
  if (!event.linkUrl) return null
  const external = isExternal(event.linkUrl)
  return (
    <a
      href={event.linkUrl}
      className={`btn ${live ? 'btn-gold' : 'btn-outline'}`}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {event.linkLabel || 'ورود به رویداد'} {external ? <FiExternalLink /> : <FiArrowLeft />}
    </a>
  )
}

function ScheduleCard({ event, now }) {
  const phase = now == null ? event.phase : phaseAt(event, now)
  const live = phase === 'live'
  return (
    <article className={`card schedule-card${live ? ' is-live' : ''}`}>
      {event.imageUrl && <img className="schedule-card-img" src={event.imageUrl} alt="" loading="lazy" />}
      <div className="schedule-card-body">
        <div className="schedule-card-when">
          <FiCalendar /> {formatFa(event.startsAt)}
        </div>
        <h2 className="schedule-card-title">{event.title}</h2>
        {live ? (
          <div className="schedule-live"><span className="schedule-live-dot" /> در حال برگزاری</div>
        ) : phase === 'upcoming' ? (
          <Countdown target={event.startsAt} now={now} />
        ) : null}
        {event.description && <p className="schedule-card-desc">{event.description}</p>}
        {phase !== 'past' && <EventLink event={event} live={live} />}
      </div>
    </article>
  )
}

export default function EventsScheduleView({ initial }) {
  const { data, now } = useSchedule(initial)
  const [showPast, setShowPast] = useState(false)
  // An event that ended while the page was open moves to the past list.
  const all = [...data.upcoming, ...data.past]
  const current = now == null ? data.upcoming : all.filter((e) => phaseAt(e, now) !== 'past')
  const past = now == null ? data.past : all.filter((e) => phaseAt(e, now) === 'past')

  return (
    <>
      {!current.length ? (
        <div className="empty">رویداد بعدی به‌زودی اعلام می‌شود</div>
      ) : (
        <div className="schedule-list">
          {current.map((e) => <ScheduleCard key={e.id} event={e} now={now} />)}
        </div>
      )}

      {past.length > 0 && (
        <div className="schedule-past">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPast((v) => !v)} aria-expanded={showPast}>
            رویدادهای گذشته <FiChevronDown style={{ transform: showPast ? 'rotate(180deg)' : undefined }} />
          </button>
          {showPast && (
            <div className="schedule-list mt-2">
              {past.map((e) => <ScheduleCard key={e.id} event={e} now={now} />)}
            </div>
          )}
        </div>
      )}
    </>
  )
}
