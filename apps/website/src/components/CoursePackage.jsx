import { FiCheck, FiStar } from 'react-icons/fi'

/**
 * A course's package (`details.package`, from its ERP website content): sessions as big
 * gold numbers, services as a ticked list, then the special offer.
 *   { sessions: [{ count, title, note }], services: [string], servicesNote, offer }
 * Used by the home banner and the course page, so both read the same list.
 */
export default function CoursePackage({ pkg }) {
  if (!pkg) return null
  const sessions = pkg.sessions || []
  const services = pkg.services || []

  return (
    <div className="pkg">
      {sessions.length > 0 && (
        <div className="pkg-sessions">
          {sessions.map((s) => (
            <div key={s.title} className="pkg-session">
              <span className="pkg-count">
                {s.count}
                {/* A bare number is a session count; a count typed with its own unit stays as is. */}
                {/^[\d۰-۹]+$/.test(s.count) && <span className="pkg-unit">جلسه</span>}
              </span>
              <strong>{s.title}</strong>
              {s.note && <small>{s.note}</small>}
            </div>
          ))}
        </div>
      )}

      {services.length > 0 && (
        <div className="pkg-services">
          <ul>
            {services.map((s) => (
              <li key={s}><FiCheck /> {s}</li>
            ))}
          </ul>
          {pkg.servicesNote && <p>{pkg.servicesNote}</p>}
        </div>
      )}

      {pkg.offer && (
        <div className="pkg-offer">
          <FiStar /> آفر ویژه: <strong>{pkg.offer}</strong>
        </div>
      )}
    </div>
  )
}
