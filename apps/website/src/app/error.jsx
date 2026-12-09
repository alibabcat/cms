'use client'

import { useEffect } from 'react'
import Link from '@/components/HoverPrefetchLink.jsx'
import Header from '@/components/Header.jsx'
import Footer from '@/components/Footer.jsx'
import { FiAlertTriangle, FiRefreshCw, FiHome } from 'react-icons/fi'

export default function AppError({ error, retry }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <>
      <Header />
      <main>
        <section className="error-page">
          <div className="error-page-inner">
            <div className="error-icon">
              <FiAlertTriangle />
            </div>
            <div className="error-code">500</div>
            <h1>خطایی رخ داده است</h1>
            <p className="desc">
              در نمایش این صفحه مشکلی پیش آمد. معمولاً این خطا موقتی است و با تلاش مجدد برطرف می‌شود.
              اگر مشکل ادامه داشت، به صفحه اصلی بازگردید.
            </p>
            <div className="error-actions">
              <button type="button" onClick={() => retry()} className="btn btn-gold">
                <FiRefreshCw /> تلاش مجدد
              </button>
              <Link href="/" className="btn btn-outline">
                <FiHome /> بازگشت به خانه
              </Link>
            </div>
            {error?.digest && (
              <div className="error-digest">کد خطا: {error.digest}</div>
            )}
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
