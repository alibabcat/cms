// A sandbox for drafts (the پاندولیسم landing is built here first). Kept out of
// Google: noindex here, disallowed in app/robots.js, left out of app/sitemap.js, and
// GA4 sends no page views for it (components/GoogleAnalytics.jsx).
import Link from 'next/link'
import {
  ArrowLeft,
  BookOpen,
  Brain,
  Flame,
  Hammer,
  Headset,
  NotebookPen,
  Radio,
  RotateCcw,
  ShieldAlert,
  Target,
  TrendingUp,
  Waves,
  Zap,
} from 'lucide-react'
import { Reveal, RevealGroup } from '@/components/Reveal.jsx'
import PendulumLanding from '@/components/pendulum/PendulumLanding.jsx'
import css from '@/components/pendulum/landing.module.css'
import { getCourseBySlug } from '@/lib/courses.js'
import staticCourses from '@/data/courses.json'

export const metadata = {
  title: 'صفحه آزمایشی',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

const SLUG = 'pandolism'

// The page's sections, in scroll order, for the chapter rail and the chart behind
// them: `side` is where the chart sits while the section is on screen (the side its
// card leaves free; RTL, so a card at the start is on the right), `focus` what it
// highlights, and `view` the camera angle the 3D scene flies to (components/pendulum/Market3D.jsx).
const CHAPTERS = [
  { id: 'start', label: 'شروع', side: 'left', view: 'wide' },
  { id: 'concept', label: 'مفهوم', side: 'right', focus: 'pendulum', view: 'pendulum' },
  { id: 'program', label: 'سرفصل‌ها', side: 'left', view: 'high' },
  { id: 'psychology', label: 'روانشناسی', side: 'right', focus: 'rsi', view: 'rsi' },
  { id: 'path', label: 'مسیر', side: 'left', view: 'depth' },
  { id: 'join', label: 'ثبت‌نام', side: 'full', focus: 'dim', view: 'far' },
]

// The psychology workshop: two sessions on «کنترل روان و انضباط معاملاتی»
// (data/courses.json); the mind's swings below are the ones the site's article
// /articles/trading-psychology describes, each with the rule it gives.
const MIND = [
  { icon: ShieldAlert, title: 'ترس', text: 'ستاپ درست را نمی‌زنید، حد ضرر را تنگ می‌گذارید و سود را زود می‌بندید. ریشه‌اش اغلب حجم بیش از اندازه است.' },
  { icon: TrendingUp, title: 'طمع', text: 'حجم را بی‌دلیل بالا می‌برید، معامله را دیر می‌بندید و بیش از حد معامله می‌کنید. ریشه‌اش انتظار غیرواقعی است.' },
  { icon: Flame, title: 'انتقام از بازار', text: 'بعد از زیان، بی‌ستاپ و با حجم بزرگ‌تر وارد می‌شوید تا پول را پس بگیرید. قانون: بعد از دو زیان پشت‌سرهم، چارت را ببندید.' },
  { icon: Zap, title: 'FOMO', text: 'قیمتی را دنبال می‌کنید که نیمی از حرکتش را رفته. هیچ حرکتی آخرین حرکت بازار نیست.' },
  { icon: NotebookPen, title: 'ژورنال معامله', text: 'دلیل ورود و حالت روانی هر معامله را ثبت کنید تا ببینید کدام حال، بیشترِ زیان‌ها را ساخته است.' },
]

// The term's numbers, from the course description in data/courses.json.
const STATS = [
  { value: '۳ + ۱', label: 'جلسه آموزش و رفع اشکال' },
  { value: '۴', label: 'جلسه کارگاه عملیاتی' },
  { value: '۲', label: 'جلسه کارگاه روانشناسی' },
  { value: '۱ ماه', label: 'دستیار تریدر و پشتیبانی' },
]

const OUTCOME_ICONS = [BookOpen, Hammer, Brain, Headset, Radio]

const IDEAS = [
  { icon: Waves, title: 'نوسان', text: 'قیمت در یک ریتم رفت‌وبرگشت حرکت می‌کند.' },
  { icon: RotateCcw, title: 'بازگشت', text: 'هر حرکت تند، بازگشتی به تعادل دارد.' },
  { icon: Target, title: 'تصمیم', text: 'نقطه‌ی ورود و خروج را پیش از رسیدن قیمت بشناسید.' },
]

const STEPS = [
  { title: 'یادگیری', text: 'سه جلسه آموزش ترم اول پاندولیسم و یک جلسه رفع اشکال.' },
  { title: 'تمرین', text: 'چهار جلسه کارگاه عملیاتی و دو جلسه کارگاه روانشناسی و مدیریت احساسات.' },
  { title: 'همراهی', text: 'یک ماه معامله در کنار دستیار تریدر، پشتیبانی روزانه، کانال‌های اعداد طلا و ربات سیگنال.' },
]

const KEYWORDS = ['تحلیل نوسان', 'اعداد طلا', 'RSI', 'مدیریت ریسک', 'روانشناسی معامله', 'کارگاه عملیاتی', 'دستیار تریدر', 'ربات سیگنال', 'پشتیبانی روزانه']

/** The course from the ERP; the copy in data/courses.json when the ERP has none. */
async function loadCourse() {
  try {
    const c = await getCourseBySlug(SLUG)
    if (c) return { tagline: c.details.tagline, outcomes: c.details.outcomes, href: `/courses/${c.slug}` }
  } catch {
    // ERP unreachable: fall through to the local copy.
  }
  const s = staticCourses.find((c) => c.slug === SLUG)
  return { tagline: s?.summary?.tagline || '', outcomes: s?.details?.learning?.outcomes || [], href: '/courses' }
}

/** One viewport-high chapter; `side` puts its card at the start (right) or end (left). */
function Chapter({ id, side = 'start', wide = false, children }) {
  return (
    <section id={id} className="flex min-h-svh scroll-mt-0 items-center py-28">
      <div className={`container flex w-full ${side === 'end' ? 'justify-end' : 'justify-start'}`}>
        <Reveal className={`${css.glass} w-full p-7 md:p-10 ${wide ? 'max-w-3xl' : 'max-w-xl'}`}>{children}</Reveal>
      </div>
    </section>
  )
}

function Label({ n, children }) {
  return (
    <p className={css.chapter}>
      <span dir="ltr">{n}</span>
      <span>{children}</span>
    </p>
  )
}

export default async function TestPage() {
  const course = await loadCourse()

  return (
    <PendulumLanding chapters={CHAPTERS}>
      {/* ── 01 Hero ─────────────────────────────────────────────── */}
      <section id="start" className="relative flex min-h-svh flex-col justify-end pt-28 pb-10 md:justify-center md:pb-0">
        <div className="container w-full">
          <Reveal className={`max-w-xl ${css.heroCard}`}>
            <span className={css.badge}>
              <span className={css.dot} />
              ترم اول · ظرفیت محدود
            </span>
            <h1 className="mt-6 mb-5 text-[2.6rem] leading-[1.15] font-black tracking-tight md:text-7xl">
              بازار مثل <span className="gold-text">پاندول</span>
              <br />
              نوسان می‌کند
            </h1>
            {course.tagline && <p className="mb-8 max-w-lg max-md:hidden text-base leading-8 text-[var(--muted)] md:text-lg">{course.tagline}</p>}
            <div className="flex flex-wrap gap-3">
              <Link href={course.href} className="btn btn-gold">
                مشاهده دوره پاندولیسم
                <ArrowLeft size={18} aria-hidden="true" />
              </Link>
              <a href="#concept" className="btn btn-outline backdrop-blur">پاندولیسم چیست؟</a>
            </div>
          </Reveal>

          <Reveal delay={0.15} className={`${css.stats} ${css.wideOnly} mt-10 max-w-3xl`}>
            {STATS.map((s) => (
              <div key={s.label} className={css.stat}>
                <span className={css.statValue}>{s.value}</span>
                <span className={css.statLabel}>{s.label}</span>
              </div>
            ))}
          </Reveal>
        </div>
        <div className="absolute inset-x-0 bottom-8 hidden justify-center md:flex">
          <span className={css.cue}>
            <span className={css.mouse} aria-hidden="true" />
            اسکرول کنید
          </span>
        </div>
      </section>

      {/* ── 02 Concept ──────────────────────────────────────────── */}
      <Chapter id="concept" side="end">
        <Label n="01">مفهوم</Label>
        <h2 className="mb-4 text-3xl leading-tight font-black md:text-4xl">ریتم را ببینید، نه نویز را</h2>
        <p className="mb-7 leading-8 text-[var(--muted)]">
          پاندولیسم یاد می‌دهد نوسان قیمت را مثل حرکت یک پاندول بخوانید: هر رفتی برگشتی دارد، و هر برگشت
          نقطه‌ای برای تصمیم است.
        </p>
        <p className="mb-7 text-sm leading-7 text-[var(--muted)]">
          در نمودار پشت این متن، وزنه‌ی پاندول همان آخرین قیمت است؛ خط طلایی، ردی است که از نوسانش به جا
          مانده و خط‌چین وسط، تعادلی که قیمت دورش می‌چرخد.
        </p>
        <RevealGroup className="grid gap-3 sm:grid-cols-3">
          {IDEAS.map(({ icon: Icon, title, text }) => (
            <div key={title} className={`${css.tile} flex-col`}>
              <span className={css.icon}><Icon size={20} aria-hidden="true" /></span>
              <div>
                <h3 className="mb-1 font-black">{title}</h3>
                <p className="text-sm leading-6 text-[var(--muted)]">{text}</p>
              </div>
            </div>
          ))}
        </RevealGroup>
      </Chapter>

      {/* ── 03 Program ──────────────────────────────────────────── */}
      {course.outcomes.length > 0 && (
        <Chapter id="program" side="start" wide>
          <Label n="02">سرفصل‌ها</Label>
          <h2 className="mb-7 text-3xl leading-tight font-black md:text-4xl">در ترم اول چه می‌گیرید</h2>
          <RevealGroup role="list" className="grid gap-3 md:grid-cols-2">
            {course.outcomes.map((o, i) => {
              const Icon = OUTCOME_ICONS[i % OUTCOME_ICONS.length]
              return (
                <div key={o} role="listitem" className={`${css.tile} h-full`}>
                  <span className={css.icon}><Icon size={20} aria-hidden="true" /></span>
                  <span className="pt-2 leading-7">{o}</span>
                </div>
              )
            })}
          </RevealGroup>
        </Chapter>
      )}

      <div className={css.band} aria-hidden="true">
        <div className={css.track}>
          {[...KEYWORDS, ...KEYWORDS].map((k, i) => (
            <span key={i}>{k}</span>
          ))}
        </div>
      </div>

      {/* ── 04 Psychology ───────────────────────────────────────── */}
      <Chapter id="psychology" side="end" wide>
        <Label n="03">کارگاه روانشناسی</Label>
        <h2 className="mb-4 text-3xl leading-tight font-black md:text-4xl">
          پاندول <span className="gold-text">ذهن</span> معامله‌گر
        </h2>
        <p className="mb-4 leading-8 text-[var(--muted)]">
          قیمت بین اشباع خرید و اشباع فروش نوسان می‌کند و ذهن معامله‌گر بین طمع و ترس. پاندول پایین نمودار
          همین را نشان می‌دهد: RSI بالای ۷۰ جایی است که طمع وسوسه می‌کند، زیر ۳۰ جایی که ترس تصمیم می‌گیرد.
          یک استراتژی درست با ذهن اشتباه، از یک استراتژی اشتباه با ذهن درست بدتر عمل می‌کند.
        </p>
        <div className="mb-7 flex flex-wrap gap-2">
          <span className={css.badge}>۲ جلسه کارگاهی</span>
          <span className={css.badge}>کنترل روان و انضباط معاملاتی</span>
          <span className={css.badge}>مدیریت احساسات</span>
        </div>
        <RevealGroup role="list" className="grid gap-3 md:grid-cols-2">
          {MIND.map(({ icon: Icon, title, text }) => (
            <div key={title} role="listitem" className={`${css.tile} h-full`}>
              <span className={css.icon}><Icon size={20} aria-hidden="true" /></span>
              <div>
                <h3 className="mb-1 font-black">{title}</h3>
                <p className="text-sm leading-6 text-[var(--muted)]">{text}</p>
              </div>
            </div>
          ))}
        </RevealGroup>
        <Link href="/articles/trading-psychology" className="btn btn-outline btn-sm mt-7 backdrop-blur">
          مقاله‌ی روانشناسی معامله‌گری را بخوانید
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>
      </Chapter>

      {/* ── 05 Path ─────────────────────────────────────────────── */}
      <Chapter id="path" side="start">
        <Label n="04">مسیر</Label>
        <h2 className="mb-8 text-3xl leading-tight font-black md:text-4xl">از تماشا تا معامله</h2>
        <ol className={css.steps}>
          {STEPS.map((s, i) => (
            <li key={s.title} className={css.step}>
              <span className={css.stepNum}>{(i + 1).toLocaleString('fa-IR')}</span>
              <div className="pt-1">
                <h3 className="mb-1 text-lg font-black">{s.title}</h3>
                <p className="leading-7 text-[var(--muted)]">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Chapter>

      {/* ── 06 Join ─────────────────────────────────────────────── */}
      <section id="join" className="flex min-h-svh items-center justify-center py-28">
        <div className="container flex w-full justify-center">
          <Reveal className={`${css.glass} w-full max-w-2xl p-8 text-center md:p-14`}>
            <span className={css.badge}>
              <span className={css.dot} />
              ظرفیت هر ترم محدود است
            </span>
            <h2 className="mt-6 mb-4 text-3xl leading-tight font-black md:text-5xl">
              با <span className="gold-text">ریتم بازار</span> همراه شوید
            </h2>
            <p className="mx-auto mb-9 max-w-md leading-8 text-[var(--muted)]">
              آموزش، کارگاه عملیاتی و یک ماه همراهی؛ همه در ترم اول دوره پاندولیسم کاربردی.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href={course.href} className="btn btn-gold">
                مشاهده دوره و ثبت‌نام
                <ArrowLeft size={18} aria-hidden="true" />
              </Link>
              <Link href="/contact" className="btn btn-outline backdrop-blur">گفت‌وگو با مشاور</Link>
            </div>
          </Reveal>
        </div>
      </section>
    </PendulumLanding>
  )
}
