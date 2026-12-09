import Link from '@/components/HoverPrefetchLink.jsx'
import { FiArrowLeft, FiBarChart2, FiBookOpen, FiHeadphones } from 'react-icons/fi'
import ChartAnimation from '../ChartAnimation.jsx'

export default function HomeHero({ featuredCourse }) {
  const courseHref = featuredCourse ? `/courses/${featuredCourse.slug}` : '/courses'
  const courseLabel = featuredCourse ? `${featuredCourse.preRegistration ? 'پیش‌ثبت‌نام' : 'ثبت‌نام'} ${featuredCourse.title}` : 'ثبت‌نام دوره'

  return (
    <section className="hero">
      <div className="hero-inner">
        <div className="hero-bg-chart" aria-hidden="true">
          <ChartAnimation />
        </div>

        <div className="hero-text">
          <span className="hero-tag">موسسه مشاوره و آموزش کیاوش</span>
          <h1>
            مهندسی ذهن یک
            <span className="gold hero-title-accent">معامله‌گر برنده</span>
          </h1>
          <p className="lead">
            با آموزش، مشاوره و استراتژی‌های عملی در بازارهای مالی همراه شما هستیم.
          </p>
          <div className="hero-actions">
            {/* The featured course leads (green, full width); the free assessment
                sits beside «درخواست مشاوره» in gold. */}
            <Link href={courseHref} className="btn hero-btn-primary">
              {courseLabel} <FiArrowLeft />
            </Link>
            <Link href="/questionnaire" className="btn hero-btn-course">
              <FiBarChart2 /> <span>الان وقتشه! ارزیابی رایگان</span>
            </Link>
            <Link href="/contact" className="hero-link">
              درخواست مشاوره <FiArrowLeft />
            </Link>
          </div>
        </div>
      </div>

      <div className="hero-portrait-wrap">
        <div className="hero-portrait-frame">
          <img
            className="hero-portrait"
            src="/assets/master-kiawosch-office.webp"
            alt="استاد کیاوش"
            width="1400"
            height="788"
          />
        </div>
      </div>

      <div className="container hero-features-wrap">
        <div className="hero-features">
          <div className="hero-feature">
            <span className="hero-feature-icon"><FiBookOpen /></span>
            <span>آموزش حرفه‌ای</span>
          </div>
          <div className="hero-feature">
            <span className="hero-feature-icon"><FiBarChart2 /></span>
            <span>تحلیل و استراتژی</span>
          </div>
          <div className="hero-feature">
            <span className="hero-feature-icon"><FiHeadphones /></span>
            <span>مشاوره تخصصی</span>
          </div>
        </div>
      </div>

    </section>
  )
}
