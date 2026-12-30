import Link from '@/components/HoverPrefetchLink.jsx'
import { toman, depositWords } from '@/lib/api.js'
import { formatEventDate, NEWCOMERS_NOTICE } from '@/lib/events.js'
import { EventStatusBadge } from '@/components/EventRegisterButton.jsx'
import { FiAward, FiClock, FiFileText, FiUser, FiCalendar, FiBookOpen, FiMapPin, FiUsers } from 'react-icons/fi'
import Image from 'next/image'

export function CourseCard({ course }) {
  return (
    <Link href={`/courses/${course.slug}`} className="card course-card">
      <div className="course-thumb">
        {course.image ? (
          <Image src={course.image} unoptimized={String(course.image).startsWith('http')} alt={course.title} fill sizes="(max-width: 600px) 100vw, (max-width: 960px) 50vw, 33vw" />
        ) : (
          <div className="course-thumb-fallback">
            <FiBookOpen />
          </div>
        )}
      </div>
      <div className="course-body">
        <div className="course-meta">
          <span><FiAward /> {course.level}</span>
          {course.duration && <span><FiClock /> {course.duration}</span>}
        </div>
        <h3>{course.title}</h3>
        <p className="excerpt">{course.excerpt}</p>
        <div className="course-foot">
          {course.preRegistration ? (!course.soldOut && (
            <div className="price">
              <small>بیعانه</small> {depositWords(course.preRegistrationAmount)}
            </div>
          )) : course.deposit > 0 && (
            <div className="price">
              <small>بیعانه: </small>{toman(course.deposit)} <small>تومان</small>
            </div>
          )}
          <span className={`badge ${course.soldOut ? 'badge-fail' : 'badge-gold'}`}>
            {course.soldOut ? course.closedLabel : course.preRegistration ? 'پیش‌ثبت‌نام' : 'مشاهده'}
          </span>
        </div>
      </div>
    </Link>
  )
}

export function EventCard({ event }) {
  const date = formatEventDate(event.startsAt)
  return (
    <Link href={`/gatherings/${event.slug}`} className="card course-card">
      <div className="course-thumb">
        {event.image ? (
          <Image src={event.image} unoptimized={String(event.image).startsWith('http')} alt={event.title} fill sizes="(max-width: 600px) 100vw, (max-width: 960px) 50vw, 33vw" />
        ) : (
          <div className="course-thumb-fallback">
            <FiUsers />
          </div>
        )}
      </div>
      <div className="course-body">
        <div className="course-meta">
          {date && <span><FiCalendar /> {date}</span>}
          {event.city && <span><FiMapPin /> {event.city}</span>}
        </div>
        <h3>{event.title}</h3>
        {event.newcomersOnly && (
          <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--green)', marginBottom: 6 }}>{NEWCOMERS_NOTICE}</p>
        )}
        <p className="excerpt">{event.excerpt}</p>
        <div className="course-foot">
          <div className="price">
            {event.price > 0 ? (
              <>
                {toman(event.price)} <small>تومان</small>
              </>
            ) : 'رایگان'}
          </div>
          <EventStatusBadge event={event} />
        </div>
      </div>
    </Link>
  )
}

export function ArticleCard({ article }) {
  const date = new Date(article.createdAt).toLocaleDateString('fa-IR')
  return (
    <Link href={`/articles/${article.slug}`} className="card article-card">
      <div className="cover" style={{ position: 'relative' }}>
        {article.cover ? (
          <Image src={article.cover} unoptimized={String(article.cover).startsWith('http')} alt={article.title} fill sizes="(max-width: 600px) 100vw, (max-width: 960px) 50vw, 33vw" />
        ) : (
          <div className="course-thumb-fallback">
            <FiFileText />
          </div>
        )}
      </div>
      <div className="pad">
        <div className="article-meta">
          <span><FiUser /> {article.author}</span>
          <span><FiCalendar /> {date}</span>
        </div>
        <h3 style={{ fontSize: 15.5, fontWeight: 800 }}>{article.title}</h3>
        <p className="excerpt muted mt-1" style={{ fontSize: 13.5 }}>{article.excerpt}</p>
      </div>
    </Link>
  )
}
