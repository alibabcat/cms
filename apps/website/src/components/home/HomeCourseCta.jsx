import Link from '@/components/HoverPrefetchLink.jsx'
import { toman } from '@/lib/api.js'
import { Reveal, RevealGroup } from '@/components/Reveal.jsx'
import CoursePackage from '@/components/CoursePackage.jsx'
import ConsultButton from '@/components/ConsultButton.jsx'
import {
  FiArrowLeft,
  FiAward,
  FiBookOpen,
  FiCheck,
  FiClock,
  FiStar,
  FiUsers,
} from 'react-icons/fi'
import Image from 'next/image'

/**
 * Full-width band on the home page pushing the featured course (lib/courses.js).
 * The curriculum highlights come from that course's `details`, i.e. its
 * website content in the ERP.
 */
export default function HomeCourseCta({ course }) {
  if (!course) return null

  const { details } = course
  const highlights = details.outcomes.slice(0, 4)

  return (
    <section className="section course-cta-section">
      <div className="container">
        <Reveal className="course-cta">
          <div className="course-cta-body">
            <span className="course-cta-tag">
              <FiStar /> دوره پیشنهادی موسسه کیاوش
            </span>

            <h2 className="course-cta-title">{course.title}</h2>
            <p className="course-cta-lead">{details.tagline || course.excerpt}</p>

            <div className="course-cta-meta">
              {course.level && <span><FiAward /> {course.level}</span>}
              {course.duration && <span><FiClock /> {course.duration}</span>}
              {details.studentsCount && <span><FiUsers /> {details.studentsCount}</span>}
              {details.chapters.length > 0 && (
                <span><FiBookOpen /> {details.chapters.length} فصل جامع</span>
              )}
            </div>

            {details.package ? (
              <CoursePackage pkg={details.package} />
            ) : highlights.length > 0 && (
              <ul className="course-cta-list">
                {highlights.map((item) => (
                  <li key={item}><FiCheck /> {item}</li>
                ))}
              </ul>
            )}

            <div className="course-cta-actions">
              {course.deposit > 0 && (
                <div className="course-cta-price">
                  <small style={{ display: 'block', marginBottom: 2 }}>بیعانه ثبت‌نام</small>
                  <strong>{toman(course.deposit)}</strong> <small>تومان</small>
                </div>
              )}

              <div className="course-cta-buttons">
                {course.soldOut ? (
                  <button type="button" className="btn btn-gold btn-matte" disabled style={{ opacity: 0.55, cursor: 'not-allowed' }}>
                    {course.closedLabel}
                  </button>
                ) : (
                  <a href={course.buyUrl} className="btn btn-gold btn-matte">
                    {course.preRegistration ? 'پیش‌ثبت‌نام' : 'ثبت نام'}
                  </a>
                )}
                <ConsultButton />
                <Link href={`/courses/${course.slug}`} className="hero-link">
                  مشاهده سرفصل‌ها <FiArrowLeft style={{ verticalAlign: -2 }} />
                </Link>
              </div>
            </div>
          </div>

          <div className="course-cta-media">
            {course.image ? (
              <Image src={course.image} unoptimized={String(course.image).startsWith('http')} alt={course.title} fill sizes="(max-width: 960px) 100vw, 50vw" />
            ) : (
              <div className="course-thumb-fallback"><FiBookOpen /></div>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  )
}
