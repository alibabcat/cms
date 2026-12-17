import { pageMetadata } from '@/lib/seo.js'
import Link from '@/components/HoverPrefetchLink.jsx'
import ImageWithFallback from '@/components/ImageWithFallback.jsx'
import { Reveal, RevealGroup } from '@/components/Reveal.jsx'
import {
  FiAward,
  FiTrendingUp,
  FiHeart,
  FiShield,
  FiUsers,
  FiTarget,
  FiCheckCircle,
  FiBookOpen,
  FiArrowLeft,
  FiInstagram,
  FiExternalLink,
} from 'react-icons/fi'
import { getFeaturedCourse } from '@/lib/courses.js'

export const metadata = pageMetadata({
  title: 'درباره ما',
  description:
    'داستان، رسالت و تیم موسسه آموزشی کیاوش — آموزش حرفه‌ای بازارهای مالی',
  path: '/about',
})

export default async function AboutPage() {
  const featuredCourse = await getFeaturedCourse()
  return (
    <>
      <section className="page-hero">
        <div className="container">
          <span className="badge badge-gold">مهندسی ذهن یک معامله‌گر برنده</span>
          <h1 className="mt-2">درباره موسسه آموزشی کیاوش</h1>
          <p className="muted-sub mt-1">
            ترکیب استراتژی‌های معاملاتی پیشرفته، ریاضیات بازار و روانشناسی معامله‌گری
          </p>
        </div>
      </section>

      {/* 1. Philosophy & Mission */}
      <section className="section">
        <div className="container" style={{ maxWidth: 940 }}>
          <Reveal className="content">
            <h2 style={{ fontSize: 22 }}>کیاوش یک مسیر است، نه فقط یک آموزش</h2>
            <p className="mt-1" style={{ fontSize: 16, lineHeight: 2.1 }}>
              مؤسسه آموزشی کیاوش با تکیه بر سال‌ها تجربه در حوزه بازارهای مالی بین‌المللی، با هدف آموزش
              اصولی و حرفه‌ای معامله‌گری در بازار فارکس و طلای جهانی (XAUUSD) تأسیس شده است. در کیاوش،
              ما باور داریم که موفقیت در ترید تنها با یادگیری چند اندیکاتور به دست نمی‌آید؛ بلکه حاصل
              همگرایی سه رکن اساسی است: <strong>دانش فنی دقیق</strong>، <strong>مهندسی و انضباط ذهن</strong> و{' '}
              <strong>مدیریت علمی سرمایه</strong>.
            </p>

            <RevealGroup className="grid grid-3 mt-3" style={{ gap: 16 }}>
              <div className="card" style={{ padding: 20 }}>
                <div className="icon" style={{ width: 44, height: 44 }}><FiTrendingUp /></div>
                <h4 style={{ fontSize: 15, fontWeight: 800 }}>استراتژی بر اساس اعداد</h4>
                <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                  درک عمیق ساختار نقدینگی، برآیند نیروها و نقاط کلیدی برگشت روند.
                </p>
              </div>

              <div className="card" style={{ padding: 20 }}>
                <div className="icon" style={{ width: 44, height: 44 }}><FiHeart /></div>
                <h4 style={{ fontSize: 15, fontWeight: 800 }}>مهندسی ذهن تریدر</h4>
                <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                  کنترل ترس و طمع، غلبه بر خطاهای شناختی و ساخت انضباط آهنین در معامله.
                </p>
              </div>

              <div className="card" style={{ padding: 20 }}>
                <div className="icon" style={{ width: 44, height: 44 }}><FiShield /></div>
                <h4 style={{ fontSize: 15, fontWeight: 800 }}>مدیریت ریسک بهینه</h4>
                <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                  فرمول حد ضرر ۲۰ پیپی و نسبت ریسک به ریوارد منطقی برای حفظ و رشد مستمر حساب.
                </p>
              </div>
            </RevealGroup>
          </Reveal>
        </div>
      </section>

      {/* 2. Founder / Master Bio Section */}
      <section className="section section-alt">
        <div className="container" style={{ maxWidth: 960 }}>
          <Reveal className="card" style={{ padding: 36, textAlign: 'right', border: '1px solid rgba(13, 109, 77, 0.35)' }}>
            <div className="grid grid-2" style={{ gridTemplateColumns: '200px 1fr', gap: 32, alignItems: 'center' }}>
              {/* Master Avatar / Emblem */}
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    width: 160,
                    height: 160,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, var(--card-2), var(--bg))',
                    border: '3px solid var(--green)',
                    overflow: 'hidden',
                    margin: '0 auto',
                    boxShadow: '0 0 30px rgba(13, 109, 77, 0.35)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ImageWithFallback
                    src="/assets/master-kiawosch.jpg"
                    alt="استاد کیاوش - بنیان‌گذار موسسه آموزشی کیاوش"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    fallback={
                      <span style={{ fontSize: 40, fontWeight: 900, color: 'var(--green)' }}>استاد</span>
                    }
                  />
                </div>
                <div style={{ marginTop: 14 }}>
                  <strong style={{ fontSize: 18, display: 'block' }}>استاد کیاوش</strong>
                  <span className="muted" style={{ fontSize: 13 }}>بنیان‌گذار و استاد ارشد</span>
                </div>

                {/* Instagram links */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
                  <a
                    href="https://www.instagram.com/kiawosch.trade"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-outline btn-sm"
                    style={{ fontSize: 11.5, padding: '5px 8px', justifyContent: 'center' }}
                  >
                    <FiInstagram style={{ color: 'var(--green)' }} /> kiawosch.trade
                  </a>
                  <a
                    href="https://www.instagram.com/kiawosch"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-outline btn-sm"
                    style={{ fontSize: 11.5, padding: '5px 8px', justifyContent: 'center' }}
                  >
                    <FiInstagram style={{ color: 'var(--green)' }} /> kiawosch
                  </a>
                </div>
              </div>

              {/* Bio & Credentials */}
              <div>
                <span className="badge badge-gold">رزومه و معرفی بنیان‌گذار</span>
                <h3 style={{ fontSize: 22, fontWeight: 900, marginTop: 8 }}>
                  استاد کیاوش؛ معمار استراتژی اعداد و روانشناسی بازار
                </h3>
                <p className="muted mt-1" style={{ fontSize: 14.5, lineHeight: 2.1 }}>
                  استاد کیاوش با بیش از <strong>۲۰ سال سابقه تخصصی</strong> و مستمر در بازارهای مالی بین‌المللی،
                  از برجسته‌ترین مربیان و استراتژیست‌های بازار طلا و فارکس در ایران است. وی مبدع سیستم معاملاتی
                  «برآیند نیروها و اعداد کیاوش» است که با تلفیق ریاضیات هندسی و ساختار عرضه و تقاضا، نقاط
                  حساس چرخشی بازار را با دقت بالا شناسایی می‌کند.
                </p>

                <ul className="checklist mt-2" style={{ fontSize: 14 }}>
                  <li><FiCheckCircle className="li-icon" /> مبدع استراتژی‌های ۴ سطحی برنز، نقره‌ای، طلایی و دایموند</li>
                  <li><FiCheckCircle className="li-icon" /> استاد و منتور ارشد بیش از ۸۵۰ معامله‌گر حرفه‌ای و سودآور</li>
                  <li><FiCheckCircle className="li-icon" /> طراح پروتکل حد ضرر ۲۰ پیپی در نماد طلا (XAUUSD)</li>
                  <li><FiCheckCircle className="li-icon" /> بیش از ۲۰,۰۰۰ ساعت تحلیل و معامله زنده روی بازار جهانی</li>
                </ul>
              </div>
            </div>

            {/* Master's Quote */}
            <div
              className="mt-3"
              style={{
                background: 'rgba(13, 109, 77, 0.05)',
                borderRight: '3px solid var(--green)',
                padding: '16px 20px',
                borderRadius: '0 8px 8px 0',
                fontSize: 15,
                lineHeight: 1.9,
              }}
            >
              «در معامله‌گری، شما با بازار رقابت نمی‌کنید؛ بلکه با احساسات، سوگیری‌ها و بی‌نظمی درونی خودتان مواجهید.
              وقتی ذهن خود را مهندسی کنید و به چک‌لیست وفادار بمانید، بازار چاره‌ای جز سودآوری برای شما نخواهد داشت.»
              <div style={{ textAlign: 'left', marginTop: 8, fontSize: 13, color: 'var(--green)', fontWeight: 800 }}>
                — پیام استاد کیاوش
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 3. Competitive Advantages */}
      <section className="section">
        <div className="container" style={{ maxWidth: 940 }}>
          <Reveal className="section-head">
            <h2>مزیت‌های آموزشی موسسه کیاوش</h2>
            <div className="sub">چرا دانش‌پذیران کیاوش نتایج متفاوتی می‌گیرند؟</div>
          </Reveal>

          <RevealGroup className="grid grid-2">
            <div className="card" style={{ textAlign: 'right' }}>
              <h4 style={{ fontSize: 17, fontWeight: 800, color: 'var(--green)' }}>برنامه‌ریزی و منتورینگ اختصاصی</h4>
              <p className="muted mt-1" style={{ fontSize: 14 }}>
                هر دانشجو مسیر یادگیری و شخصیت روانی متفاوتی دارد. اساتید ما ژورنال معاملاتی شما را به صورت انفرادی بررسی و رفع اشکال می‌کنند.
              </p>
            </div>

            <div className="card" style={{ textAlign: 'right' }}>
              <h4 style={{ fontSize: 17, fontWeight: 800, color: 'var(--green)' }}>کارگاه‌های عملی و لایوترید</h4>
              <p className="muted mt-1" style={{ fontSize: 14 }}>
                یادگیری در کنار اساتید در شرایط واقعی بازار؛ جایی که نحوه تصمیم‌گیری در ثانیه‌های حساس بازار را به صورت زنده تجربه می‌کنید.
              </p>
            </div>

            <div className="card" style={{ textAlign: 'right' }}>
              <h4 style={{ fontSize: 17, fontWeight: 800, color: 'var(--green)' }}>سیستم ارزیابی مستمر عملکرد</h4>
              <p className="muted mt-1" style={{ fontSize: 14 }}>
                تمرین‌ها و آزمون‌های مرحله‌به‌مرحله تا اطمینان از تسلط کامل بر هر گام قبل از ورود به سطح پیشرفته‌تر.
              </p>
            </div>

            <div className="card" style={{ textAlign: 'right' }}>
              <h4 style={{ fontSize: 17, fontWeight: 800, color: 'var(--green)' }}>دسترسی مادام‌العمر و پشتیبانی</h4>
              <p className="muted mt-1" style={{ fontSize: 14 }}>
                شما پس از اتمام دوره رها نمی‌شوید؛ عضویت در جامعه تریدرهای کیاوش و دریافت آپدیت‌ها و وبینارهای تحلیلی هفتگی همواره ادامه دارد.
              </p>
            </div>
          </RevealGroup>

          <Reveal className="mt-3" style={{ textAlign: 'center' }}>
            <Link href={featuredCourse ? `/courses/${featuredCourse.slug}` : '/courses'} className="btn btn-gold">
              <FiBookOpen /> {featuredCourse ? featuredCourse.title : 'دوره‌های آموزشی'}
            </Link>
            <Link href="/contact" className="btn btn-outline" style={{ marginInlineStart: 12 }}>
              درخواست مشاوره اختصاصی
            </Link>
          </Reveal>
        </div>
      </section>
    </>
  )
}
