import { notFound } from 'next/navigation'
import Link from 'next/link'
import { FiArrowRight, FiCalendar, FiMapPin, FiUser, FiAward } from 'react-icons/fi'
import { getInstructorBySlug } from '@/lib/instructors.js'
import { getCourses } from '@/lib/courses.js'
import VideoPlayer from '@/components/VideoPlayer.jsx'
import ChooseInstructorButton from '@/components/instructors/ChooseInstructorButton.jsx'
import { CLASS_MODE_LABEL, cardImage, formatDuration } from '@/components/instructors/labels.js'
import '@/components/instructors/instructors.css'

// One «الان وقتشه» instructor, from /admin/instructors. Rendered per request like the
// rest of the site; only a published instructor and published student videos show.

const SITE_URL = process.env.SITE_URL || 'http://localhost:4630'
const absolute = (url) => (!url ? undefined : /^https?:\/\//.test(url) ? url : `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`)

/** The course this instructor's choose button registers for: the first one still on sale. */
async function courseFor(instructor) {
  if (!instructor.courseIds?.length) return null
  const courses = await getCourses({ sort: 'oldest' }).catch(() => [])
  const linked = courses.filter((c) => instructor.courseIds.includes(String(c.id)))
  return linked.find((c) => !c.soldOut) || linked[0] || null
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const i = await getInstructorBySlug(slug)
  if (!i) return { title: 'مدرس یافت نشد' }
  const title = i.metaTitle || (i.title ? `${i.name} | ${i.title}` : i.name)
  const description = i.metaDescription || i.summary || undefined
  const image = i.ogImage || i.portraitUrl
  return {
    title,
    description,
    alternates: { canonical: `/instructors/${i.slug}` },
    openGraph: { title, description, type: 'profile', images: image ? [image] : undefined },
  }
}

function Section({ title, children }) {
  return (
    <div className="course-section-card inst-section">
      <h2>{title}</h2>
      {children}
    </div>
  )
}

function Paragraphs({ text }) {
  return String(text || '')
    .split(/\n\s*\n/)
    .filter((p) => p.trim())
    .map((p, i) => <p key={i} style={{ lineHeight: 2, whiteSpace: 'pre-line', marginBottom: 10 }}>{p}</p>)
}

export default async function InstructorPage({ params }) {
  const { slug } = await params
  const instructor = await getInstructorBySlug(slug)
  if (!instructor) notFound()
  const course = await courseFor(instructor)
  const isTeacher = instructor.type === 'TEACHER'
  const videos = instructor.videos || []

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: instructor.name,
    jobTitle: instructor.title || undefined,
    description: instructor.summary || undefined,
    image: absolute(instructor.portraitUrl),
    url: `${SITE_URL}/instructors/${instructor.slug}`,
    worksFor: { '@type': 'EducationalOrganization', name: 'مؤسسه آموزشی کیاوش', url: SITE_URL },
  }

  return (
    <section className="section" style={{ paddingTop: 28 }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <div className="container">
        {course && (
          <Link href={`/courses/${course.slug}#instructors`} className="btn btn-outline btn-sm" style={{ marginBottom: 16 }}>
            <FiArrowRight /> بازگشت به انتخاب مدرس
          </Link>
        )}

        <div className="inst-hero">
          <div>
            {!isTeacher && <span className="ip-eyebrow"><FiAward /> مدرس ناظر دوره</span>}
            <h1 className="ip-name" style={{ fontSize: 'clamp(26px, 4vw, 38px)' }}>{instructor.name}</h1>
            {instructor.title && <p className="ip-role">{instructor.title}</p>}
            {instructor.summary && <p className="ip-summary">{instructor.summary}</p>}
            <div className="ip-meta">
              {instructor.marketExperience && <span>سابقه بازار: {instructor.marketExperience}</span>}
              {instructor.teachingExperience && <span>سابقه تدریس: {instructor.teachingExperience}</span>}
            </div>
            {isTeacher && (
              <div className="inst-cta">
                <ChooseInstructorButton course={course} instructor={instructor} label="انتخاب این مدرس" />
              </div>
            )}
          </div>
          <div className="ip-portrait">
            <div className="ip-portrait-inner">
              {instructor.portraitUrl || cardImage(instructor) ? (
                <img src={instructor.portraitUrl || cardImage(instructor)} alt={`تصویر ${instructor.name}`} />
              ) : (
                <span className="ip-portrait-empty"><FiUser /></span>
              )}
            </div>
          </div>
        </div>

        {instructor.introVideoUrl && (
          <Section title="ویدئوی معرفی">
            <VideoPlayer src={instructor.introVideoUrl} poster={instructor.introVideoCover} captions={instructor.introVideoCaptions} title={`معرفی ${instructor.name}`} />
          </Section>
        )}

        {instructor.bio && (
          <Section title="بیوگرافی">
            <Paragraphs text={instructor.bio} />
          </Section>
        )}

        {instructor.journey && (
          <Section title="مسیر آشنایی با پاندولیسم">
            <Paragraphs text={instructor.journey} />
          </Section>
        )}

        {(instructor.teachingStyle || instructor.styleTraits?.length > 0) && (
          <Section title="فلسفه و سبک تدریس">
            <Paragraphs text={instructor.teachingStyle} />
            {instructor.styleTraits?.length > 0 && (
              <ul className="ip-traits">{instructor.styleTraits.map((t) => <li key={t}>{t}</li>)}</ul>
            )}
          </Section>
        )}

        {instructor.education?.length > 0 && (
          <Section title="رزومه، سوابق و تحصیلات">
            <ul className="inst-list">{instructor.education.map((t) => <li key={t}>{t}</li>)}</ul>
          </Section>
        )}

        {instructor.achievements?.length > 0 && (
          <Section title="مدارک و افتخارات">
            <ul className="inst-list">{instructor.achievements.map((t) => <li key={t}>{t}</li>)}</ul>
          </Section>
        )}

        {videos.length > 0 && (
          <Section title={`تجربه دانشجویان ${instructor.name}`}>
            <div className="inst-videos">
              {videos.map((v) => (
                <article key={v.id} className="inst-video-card">
                  <VideoPlayer src={v.videoUrl} poster={v.coverUrl} title={v.title || 'تجربه دانشجو'} />
                  <h3>{v.title || 'تجربه دانشجو'}</h3>
                  <p>
                    {[v.student.name || 'دانشجوی دوره', v.student.courseLabel, v.student.attendedAt, formatDuration(v.durationSec)].filter(Boolean).join(' · ')}
                  </p>
                  {v.description && <p>{v.description}</p>}
                </article>
              ))}
            </div>
            <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
              نتایج هر دانشجو به شرایط و عملکرد خود او بستگی دارد و معامله در بازارهای مالی همراه با ریسک است؛ این تجربه‌ها تضمین سود نیستند.
            </p>
          </Section>
        )}

        {isTeacher && (instructor.scheduleText || instructor.classMode) && (
          <Section title="برنامه کلاس">
            <div className="ip-meta" style={{ marginTop: 0 }}>
              {instructor.scheduleText && <span><FiCalendar /> {instructor.scheduleText}</span>}
              {CLASS_MODE_LABEL[instructor.classMode] && <span><FiMapPin /> {CLASS_MODE_LABEL[instructor.classMode]}</span>}
            </div>
            <div className="inst-cta">
              <ChooseInstructorButton course={course} instructor={instructor} />
              {course && <Link href={`/courses/${course.slug}#instructors`} className="btn btn-outline">مقایسه با مدرسین دیگر</Link>}
            </div>
          </Section>
        )}
      </div>
    </section>
  )
}
