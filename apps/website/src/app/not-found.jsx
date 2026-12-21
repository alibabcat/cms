import Link from '@/components/HoverPrefetchLink.jsx'
import Header from '@/components/Header.jsx'
import Footer from '@/components/Footer.jsx'
import { FiHome, FiBookOpen } from 'react-icons/fi'
import Pendulum404 from '@/components/Pendulum404.jsx'
import { getSettings } from '@/lib/server-api.js'

// noindex here too: the root layout's `index, follow` otherwise goes out beside
// the noindex Next adds to a 404, two robots tags that contradict each other.
export const metadata = { title: 'صفحه یافت نشد', robots: { index: false, follow: true } }

export default async function NotFound() {
  const settings = await getSettings()
  return (
    <>
      <Header />
      <main>
        <section className="error-page">
          <div className="error-page-inner">
            <Pendulum404 />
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
      <Footer enamadUrl={settings.enamadUrl} zibalTrustUrl={settings.zibalTrustUrl} />
    </>
  )
}
