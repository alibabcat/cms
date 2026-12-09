import Link from '@/components/HoverPrefetchLink.jsx'
import Header from '@/components/Header.jsx'
import Footer from '@/components/Footer.jsx'
import { FiCompass, FiHome, FiBookOpen } from 'react-icons/fi'

export const metadata = { title: 'صفحه یافت نشد' }

export default function NotFound() {
  return (
    <>
      <Header />
      <main>
        <section className="error-page">
          <div className="error-page-inner">
            <div className="error-icon">
              <FiCompass />
            </div>
            <div className="error-code">404</div>
            <h1>صفحه مورد نظر پیدا نشد</h1>
            <p className="desc">
              به نظر می‌رسد آدرسی که دنبال آن هستید وجود ندارد، تغییر کرده یا حذف شده است.
              می‌توانید به صفحه اصلی بازگردید یا از میان دوره‌های موسسه کیاوش یکی را انتخاب کنید.
            </p>
            <div className="error-actions">
              <Link href="/" className="btn btn-gold">
                <FiHome /> بازگشت به خانه
              </Link>
              <Link href="/courses" className="btn btn-outline">
                <FiBookOpen /> مشاهده دوره‌ها
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
