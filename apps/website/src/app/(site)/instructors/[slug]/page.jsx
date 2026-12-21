import { pageMetadata } from '@/lib/seo.js'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import {
  FiArrowRight,
  FiArrowLeft,
  FiCalendar,
  FiMapPin,
  FiUser,
  FiAward,
  FiTrendingUp,
  FiBookOpen,
  FiPlayCircle,
  FiCompass,
  FiFeather,
  FiCheckCircle,
  FiStar,
  FiUsers,
  FiVideo,
  FiShield,
  FiImage,
  FiHelpCircle,
  FiMessageCircle,
  FiPhoneCall,
} from 'react-icons/fi'
import { getInstructorBySlug, getCourseInstructors } from '@/lib/instructors.js'
import { getCourses } from '@/lib/courses.js'
import VideoPlayer from '@/components/VideoPlayer.jsx'
import ChooseInstructorButton from '@/components/instructors/ChooseInstructorButton.jsx'
import CopyLinkButton from '@/components/instructors/CopyLinkButton.jsx'
import AddToCompareButton from '@/components/instructors/AddToCompareButton.jsx'
import ConsultRequestForm from '@/components/instructors/ConsultRequestForm.jsx'
import ProfileTracker from '@/components/instructors/ProfileTracker.jsx'
import SeatMeter from '@/components/instructors/SeatMeter.jsx'
import { CLASS_MODE_LABEL, formatDuration } from '@/components/instructors/labels.js'
import TeacherPhoto from '@/components/instructors/TeacherPhoto.jsx'
import { restingImage } from '@/components/instructors/restingImage.js'
import GlowImage from '@/components/GlowImage.jsx'
import '@/components/instructors/instructors.css'

// One «الان وقتشه» instructor: the profile, class and capacity from the ERP (catalog →
// «مدیریت مدرسین»), the student videos and reviews from this site. Rendered per request
// like the rest of the site; only an active teacher and published videos show.
// Laid out as the wireframe's «پروفایل اختصاصی» (03): back to the picker; portrait,
// name, summary and the choose button; the intro video; bio, resume and awards; teaching
// sample and gallery; this teacher's student videos; the class schedule; and the choose
// button again. A mentor's page lists the teachers they supervise instead of a class.

const SITE_URL = process.env.SITE_URL || 'http://localhost:4630'
const absolute = (url) => (!url ? undefined : /^https?:\/\//.test(url) ? url : `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`)
const fa = (n) => Number(n || 0).toLocaleString('fa-IR')

/**
 * The course this instructor's choose button registers for: the first one on sale where
 * their class still has a seat, else the first on sale, else the first. `?course=<slug>`
 * (from a course page) keeps that course when they teach it.
 */
async function courseFor(instructor, wantedSlug) {
  if (!instructor.courseIds?.length) return null
  const courses = await getCourses({ sort: 'oldest' }).catch(() => [])
  const linked = courses.filter((c) => instructor.courseIds.includes(String(c.id)))
  const seatsOn = (c) => instructor.courses?.find((x) => String(x.productId) === String(c.id))?.seats
  return linked.find((c) => c.slug === wantedSlug)
    || linked.find((c) => !c.soldOut && !seatsOn(c)?.full && !seatsOn(c)?.closed)
    || linked.find((c) => !c.soldOut)
    || linked[0] || null
}

/** The instructor with that course's class (schedule, type, seats) in place of their first course's. */
function withClassOf(instructor, course) {
  const cls = course && instructor.courses?.find((c) => String(c.productId) === String(course.id))
  return cls ? { ...instructor, scheduleText: cls.scheduleText, classMode: cls.classMode, seats: cls.seats } : instructor
}

async function load(slug) {
  return { instructor: await getInstructorBySlug(slug), preview: false }
}

export async function generateMetadata({ params, searchParams }) {
  const { slug } = await params
  const { instructor: i } = await load(slug)
  if (!i) return { title: 'مدرس یافت نشد' }
  const title = i.metaTitle || (i.title ? `${i.name} | ${i.title}` : i.name)
  const description = i.metaDescription || i.summary || undefined
  const image = i.ogImage || i.portraitUrl
  const keywords = Array.isArray(i.metaKeywords) && i.metaKeywords.length ? i.metaKeywords : undefined
  return {
    ...pageMetadata({ title, description, path: `/instructors/${i.slug}`, image, type: 'profile' }),
    ...(keywords && { keywords }),
    // «عدم نمایش در موتورهای جست‌وجو» on the ERP teacher; otherwise the root layout's robots.
    ...(i.noIndex && { robots: { index: false, follow: true } }),
  }
}

function Section({ icon: Icon, title, children, id }) {
  return (
    <section className="pf-section" id={id}>
      <h2 className="pf-section-title">
        <span className="pf-section-icon" aria-hidden="true"><Icon /></span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function Paragraphs({ text }) {
  return String(text || '')
    .split(/\n\s*\n/)
    .filter((p) => p.trim())
    .map((p, i) => <p key={i} className="pf-text">{p}</p>)
}

/** Another instructor of the course, as a small linked card. */
function PersonCard({ person, label }) {
  return (
    <Link href={`/instructors/${person.slug}`} className="pf-person">
      <span className="pf-person-img">
        <GlowImage as="span" variant="waves" frameClassName="ip-card-glow">{restingImage(person) ? <TeacherPhoto teacher={person} loading="lazy" /> : <FiUser />}</GlowImage>
      </span>
      <span className="pf-person-body">
        {label && <small>{label}</small>}
        <strong>{person.name}</strong>
        {person.title && <em>{person.title}</em>}
      </span>
      <FiArrowLeft className="pf-person-go" aria-hidden="true" />
    </Link>
  )
}

export default async function InstructorPage({ params, searchParams }) {
  const { slug } = await params
  const { instructor: found, preview } = await load(slug)
  if (!found) notFound()
  const course = await courseFor(found, (await searchParams)?.course)
  const instructor = withClassOf(found, course)
  const isTeacher = instructor.type === 'TEACHER'
  const videos = instructor.videos || []
  const samples = Array.isArray(instructor.teachingSamples) ? instructor.teachingSamples : []
  const gallery = Array.isArray(instructor.gallery) ? instructor.gallery : []
  // The rest of the course's line-up: the mentor for a teacher, the teachers for a mentor.
  const lineup = course ? await getCourseInstructors(course.id).catch(() => ({ mentors: [], teachers: [] })) : { mentors: [], teachers: [] }
  const mentors = lineup.mentors.filter((m) => m.slug !== instructor.slug)
  const teachers = lineup.teachers.filter((t) => t.slug !== instructor.slug)
  const mode = CLASS_MODE_LABEL[instructor.classMode]
  const hasCredentials = instructor.education?.length > 0 || instructor.achievements?.length > 0
  const reviews = instructor.reviews || []
  const faqs = instructor.faqs || []
  const tracking = (videoId) => (preview ? undefined : { videoId, instructor: instructor.slug, ...(course ? { courseId: String(course.id) } : {}) })

  const stats = [
    instructor.marketExperience && { icon: FiTrendingUp, label: 'سابقه بازار', value: instructor.marketExperience },
    instructor.teachingExperience && { icon: FiBookOpen, label: 'سابقه تدریس', value: instructor.teachingExperience },
    videos.length > 0 && { icon: FiVideo, label: 'تجربه دانشجویان', value: `${fa(videos.length)} ویدئو` },
    !isTeacher && teachers.length > 0 && { icon: FiUsers, label: 'مدرسین زیر نظر', value: `${fa(teachers.length)} مدرس` },
    isTeacher && mode && { icon: FiMapPin, label: 'نوع کلاس', value: mode },
  ].filter(Boolean)

  const person = {
    '@type': 'Person',
    '@id': `${SITE_URL}/instructors/${instructor.slug}#person`,
    name: instructor.name,
    jobTitle: instructor.title || undefined,
    description: instructor.summary || undefined,
    image: absolute(instructor.portraitUrl),
    url: `${SITE_URL}/instructors/${instructor.slug}`,
    worksFor: { '@type': 'EducationalOrganization', name: 'مؤسسه آموزشی کیاوش', url: SITE_URL },
  }
  // The intro video (SEO-06), only with what a VideoObject needs to be valid: a
  // thumbnail and the file. The date is when the profile was last changed.
  const introVideo = instructor.introVideoUrl && instructor.introVideoCover && instructor.updatedAt
    ? {
        '@type': 'VideoObject',
        name: `معرفی ${instructor.name}`,
        description: instructor.summary || `ویدئوی معرفی ${instructor.name}`,
        thumbnailUrl: absolute(instructor.introVideoCover),
        contentUrl: absolute(instructor.introVideoUrl),
        uploadDate: instructor.updatedAt,
        inLanguage: 'fa',
        about: { '@id': person['@id'] },
      }
    : null
  const jsonLd = { '@context': 'https://schema.org', '@graph': [person, introVideo].filter(Boolean) }

  return (
    <div className="pf">
      {!preview && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />}
      <ProfileTracker instructor={instructor.slug} courseId={course?.id} preview={preview} />

      {/* Back to the picker; portrait, name, summary and the choose button */}
      <header className={`pf-hero${isTeacher ? '' : ' is-mentor'}`}>
        <div className="container">
          {course && (
            <Link href={`/courses/${course.slug}#instructors:${instructor.slug}`} className="pf-back">
              <FiArrowRight /> {isTeacher ? 'بازگشت به انتخاب مدرس' : course.title}
            </Link>
          )}
          <div className="pf-hero-grid">
            <div className="pf-portrait">
              <div className="pf-portrait-frame">
                {restingImage(instructor) ? <TeacherPhoto teacher={instructor} alt={`تصویر ${instructor.name}`} /> : <span className="pf-portrait-empty"><FiUser /></span>}
              </div>
              <span className="pf-portrait-tag">{isTeacher ? <><FiAward /> مدرس منتخب</> : <><FiShield /> ناظر آموزشی</>}</span>
            </div>

            <div className="pf-hero-text">
              <span className={`pf-badge${isTeacher ? '' : ' is-gold'}`}>
                {isTeacher ? <><FiStar /> مدرس دوره</> : <><FiShield /> مدرس ناظر دوره</>}
              </span>
              <h1 className="pf-name">{instructor.name}</h1>
              {instructor.title && <p className="pf-role">{instructor.title}</p>}
              {instructor.summary && <p className="pf-summary">{instructor.summary}</p>}
              {instructor.styleTraits?.length > 0 && (
                <ul className="pf-traits" aria-label="سبک تدریس">{instructor.styleTraits.map((t) => <li key={t}>{t}</li>)}</ul>
              )}
              {isTeacher && course && !course.soldOut && <SeatMeter seats={instructor.seats} />}
              <div className="pf-hero-cta">
                {isTeacher ? (
                  <ChooseInstructorButton course={course} instructor={instructor} label="انتخاب این مدرس" />
                ) : (
                  course && (
                    <Link href={`/courses/${course.slug}#instructors:${instructor.slug}`} className="btn btn-gold btn-matte">
                      انتخاب مدرس دوره <FiArrowLeft />
                    </Link>
                  )
                )}
                {isTeacher && course && !course.soldOut && !instructor.seats?.full && !instructor.seats?.closed && <AddToCompareButton courseId={course.id} slug={instructor.slug} />}
                <CopyLinkButton className="btn btn-outline" />
              </div>
            </div>
          </div>

          {stats.length > 0 && (
            <dl className="pf-stats">
              {stats.map(({ icon: Icon, label, value }) => (
                <div key={label} className="pf-stat">
                  <span className="pf-stat-icon" aria-hidden="true"><Icon /></span>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </header>

      <div className="container pf-main">
        {/* Intro video, full width; plays only when asked */}
        {instructor.introVideoUrl && (
          <Section icon={FiPlayCircle} title="ویدئوی معرفی" id="intro">
            <VideoPlayer
              src={instructor.introVideoUrl}
              sources={instructor.introVideoSources}
              poster={instructor.introVideoCover}
              captions={instructor.introVideoCaptions}
              title={`معرفی ${instructor.name}`}
              className="pf-video"
              track={tracking(`intro:${instructor.slug}`)}
            />
          </Section>
        )}

        {/* Full bio | resume | credentials and awards */}
        {(instructor.bio || instructor.journey || instructor.teachingStyle || hasCredentials) && (
          <div className={`pf-about${hasCredentials ? '' : ' is-single'}`}>
            {(instructor.bio || instructor.journey || instructor.teachingStyle) && (
              <Section icon={FiUser} title="بیوگرافی کامل">
                <Paragraphs text={instructor.bio} />
                {instructor.journey && (
                  <div className="pf-sub">
                    <h3><FiCompass aria-hidden="true" /> مسیر آشنایی با پاندولیسم</h3>
                    <div className="pf-journey"><Paragraphs text={instructor.journey} /></div>
                  </div>
                )}
                {instructor.teachingStyle && (
                  <div className="pf-sub">
                    <h3><FiFeather aria-hidden="true" /> فلسفه و سبک تدریس</h3>
                    <blockquote className="pf-quote"><Paragraphs text={instructor.teachingStyle} /></blockquote>
                  </div>
                )}
              </Section>
            )}
            {hasCredentials && (
              <div className="pf-about-side">
                {instructor.education?.length > 0 && (
                  <Section icon={FiBookOpen} title="رزومه و سوابق">
                    <ul className="pf-checks">{instructor.education.map((t) => <li key={t}><FiCheckCircle aria-hidden="true" /> {t}</li>)}</ul>
                  </Section>
                )}
                {instructor.achievements?.length > 0 && (
                  <Section icon={FiAward} title="مدارک و افتخارات">
                    <ul className="pf-awards">{instructor.achievements.map((t) => <li key={t}><FiAward aria-hidden="true" /> {t}</li>)}</ul>
                  </Section>
                )}
              </div>
            )}
          </div>
        )}

        {/* Teaching sample and gallery */}
        {(samples.length > 0 || gallery.length > 0) && (
          <Section icon={FiImage} title="نمونه تدریس و گالری تصاویر">
            {samples.length > 0 && (
              <div className="pf-samples">
                {samples.map((s, i) => (
                  <figure key={s.videoUrl + i} className="pf-sample">
                    <VideoPlayer src={s.videoUrl} sources={s.sources} poster={s.coverUrl} title={s.title || 'نمونه تدریس'} track={tracking(`sample:${instructor.slug}:${i}`)} />
                    {s.title && <figcaption>{s.title}</figcaption>}
                  </figure>
                ))}
              </div>
            )}
            {gallery.length > 0 && (
              <ul className="pf-gallery">
                {gallery.map((g, i) => (
                  <li key={g.url + i}>
                    <a href={g.url} target="_blank" rel="noreferrer" className="pf-gallery-item">
                      <img src={g.url} alt={g.caption || `تصویر ${fa(i + 1)} از ${instructor.name}`} loading="lazy" />
                      {g.caption && <span>{g.caption}</span>}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        {/* This teacher's student videos */}
        {videos.length > 0 && (
          <Section icon={FiVideo} title={`تجربه دانشجویان ${instructor.name}`}>
            <div className="pf-videos">
              {videos.map((v) => (
                <article key={v.id} className="pf-video-card">
                  <VideoPlayer src={v.videoUrl} sources={v.sources} poster={v.coverUrl} title={v.title || 'تجربه دانشجو'} track={tracking(`student:${v.id}`)} />
                  <div className="pf-video-body">
                    <h3>{v.title || 'تجربه دانشجو'}</h3>
                    <p className="pf-video-meta">
                      {[v.student.name || 'دانشجوی دوره', v.student.courseLabel, v.student.attendedAt].filter(Boolean).join(' · ')}
                      {v.durationSec ? <span className="pf-duration">{formatDuration(v.durationSec)}</span> : null}
                    </p>
                    {v.description && <p className="pf-video-desc">{v.description}</p>}
                    {v.financialClaim && v.riskNote && <p className="pf-risk">{v.riskNote}</p>}
                  </div>
                </article>
              ))}
            </div>
            <p className="pf-disclaimer">
              نتایج هر دانشجو به شرایط و عملکرد خود او بستگی دارد و معامله در بازارهای مالی همراه با ریسک است؛ این تجربه‌ها تضمین سود نیستند.
            </p>
          </Section>
        )}

        {/* Written reviews (MP-10): published by an admin, names only with consent */}
        {reviews.length > 0 && (
          <Section icon={FiMessageCircle} title="نظرات دانشجویان">
            <ul className="pf-reviews">
              {reviews.map((r) => (
                <li key={r.id} className="pf-review">
                  <p>{r.text}</p>
                  <span className="muted">{[r.authorName || 'دانشجوی دوره', r.courseLabel].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {/* A mentor: the teachers they supervise */}
        {!isTeacher && teachers.length > 0 && (
          <Section icon={FiUsers} title="مدرسین زیر نظر">
            <div className="pf-people">
              {teachers.map((t) => <PersonCard key={t.id} person={t} label="مدرس دوره" />)}
            </div>
          </Section>
        )}

        {/* A teacher: class schedule, then the choose button once more */}
        {isTeacher && (
          <Section icon={FiCalendar} title="برنامه کلاس">
            <div className="pf-schedule">
              <div>
              <ul className="pf-facts">
                <li><FiCalendar aria-hidden="true" /> <span>{instructor.scheduleText || 'زمان کلاس پس از ثبت‌نام اعلام می‌شود'}</span></li>
                {mode && <li><FiMapPin aria-hidden="true" /> <span>{mode}</span></li>}
                {course && <li><FiBookOpen aria-hidden="true" /> <span>{course.title}</span></li>}
              </ul>
              {/* «برنامه کلاس | ظرفیت واقعی» (wireframe 03) */}
              {course && !course.soldOut && <SeatMeter seats={instructor.seats} />}
              </div>
              {mentors.length > 0 && (
                <div className="pf-schedule-mentor">
                  {mentors.map((m) => <PersonCard key={m.id} person={m} label="زیر نظر مدرس ناظر دوره" />)}
                </div>
              )}
            </div>
          </Section>
        )}

        {/* Questions about this teacher's class (MP-14) */}
        {faqs.length > 0 && (
          <Section icon={FiHelpCircle} title="پرسش‌های متداول">
            <div className="pf-faq">
              {faqs.map((f, i) => (
                <details key={i}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </Section>
        )}

        {/* A call back from the sales team about this teacher's class (MP-16) */}
        {isTeacher && course && !preview && (
          <Section icon={FiPhoneCall} title="درخواست مشاوره">
            <p className="pf-text muted">برای پرسش درباره کلاس {instructor.name}، شماره خود را بگذارید تا کارشناس آموزش با شما تماس بگیرد.</p>
            <ConsultRequestForm instructor={{ slug: instructor.slug, name: instructor.name }} courseTitle={course.title} />
          </Section>
        )}

        {/* Without a course on sale there is nothing to choose or register for. */}
        {course && (
        <div className="pf-final">
          <div>
            <strong>{isTeacher ? `کلاس با ${instructor.name}` : 'مدرس خودت رو انتخاب کن'}</strong>
            <span>{isTeacher ? 'انتخاب تا پیش از ثبت‌نام قطعی قابل تغییر است.' : `همه کلاس‌ها زیر نظر ${instructor.name} برگزار می‌شوند.`}</span>
          </div>
          <div className="pf-final-actions">
            {isTeacher ? (
              <>
                <ChooseInstructorButton course={course} instructor={instructor} />
                <Link href={`/courses/${course.slug}#instructors:${instructor.slug}`} className="btn btn-outline">مقایسه با مدرسین دیگر</Link>
              </>
            ) : (
              <Link href={`/courses/${course.slug}#instructors:${instructor.slug}`} className="btn btn-gold btn-matte">انتخاب مدرس دوره <FiArrowLeft /></Link>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  )
}
