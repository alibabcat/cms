'use client'

import { useEffect } from 'react'
import { FiAlertTriangle, FiRefreshCw, FiHome } from 'react-icons/fi'
import Link from '@/components/HoverPrefetchLink.jsx'

// global-error replaces the root layout when active, so it must define its own
// <html>/<body> and re-apply the theme + global styles. metadata exports are
// not supported here; a React 19 <title> in the <head> is the only way to set
// the document title from a client error boundary.
export default function GlobalError({ error, retry }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <html lang="fa" dir="rtl" data-theme="dark" suppressHydrationWarning>
      <head>
        <title>خطای سامانه | موسسه آموزشی کیاوش</title>
        <style>{`
          :root {
            --bg: #010403; --card: #04140f; --border: #123729; --border-2: #1c513e;
            --text: #f7faf8; --muted: #9fb0a8;
            --gold: #e6b840; --gold-light: #f5d77a; --gold-bright: #f0c445;
            --gold-mid: #c49a2a; --gold-dark: #9a7818;
            --gold-grad: linear-gradient(135deg, #c49a2a 0%, #f5d77a 30%, #f0c445 55%, #e6b840 80%, #9a7818 100%);
            --gold-btn: linear-gradient(135deg, #e6b840 0%, #f5d77a 35%, #f0c445 70%, #c49a2a 100%);
            --radius: 12px;
          }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            font-family: Tahoma, sans-serif;
            background: var(--bg); color: var(--text);
            line-height: 2; direction: rtl; text-align: right;
          }
          a { color: inherit; text-decoration: none; }
          button { font-family: inherit; cursor: pointer; }
          .error-page {
            min-height: 100vh; display: grid; place-items: center;
            padding: 80px 0; text-align: center;
            background:
              radial-gradient(ellipse 60% 50% at 50% 0%, rgba(230, 184, 64, 0.08), transparent 70%),
              var(--bg);
          }
          .error-page-inner { max-width: 620px; margin: 0 auto; padding: 0 20px; }
          .error-code {
            font-size: clamp(90px, 18vw, 180px); font-weight: 900; line-height: 1;
            background: var(--gold-grad);
            -webkit-background-clip: text; background-clip: text;
            -webkit-text-fill-color: transparent; color: transparent;
            letter-spacing: -2px; margin-bottom: 8px;
            filter: drop-shadow(0 6px 30px rgba(230, 184, 64, 0.18));
          }
          .error-icon {
            width: 72px; height: 72px; margin: 0 auto 22px; border-radius: 18px;
            display: grid; place-items: center;
            border: 1.5px solid var(--gold);
            background: linear-gradient(135deg, rgba(230, 184, 64, 0.18), rgba(154, 120, 24, 0.05));
            color: var(--gold);
          }
          .error-icon svg { width: 34px; height: 34px; }
          .error-page h1 { font-size: clamp(22px, 3vw, 30px); font-weight: 900; margin-bottom: 12px; }
          .error-page p.desc { color: var(--muted); font-size: 15.5px; line-height: 2; max-width: 480px; margin: 0 auto 30px; }
          .error-actions { display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; }
          .error-digest { margin-top: 24px; font-size: 12px; color: var(--muted); direction: ltr; unicode-bidi: embed; }
          .btn {
            display: inline-flex; align-items: center; gap: 8px;
            padding: 12px 24px; border-radius: var(--radius);
            font-weight: 700; font-size: 14.5px; border: 1px solid transparent;
            transition: all 0.2s ease;
          }
          .btn-gold {
            background: var(--gold-btn);
            color: #141005;
            border: 1px solid rgba(245, 215, 122, 0.5);
            box-shadow: 0 2px 14px rgba(230, 184, 64, 0.28);
          }
          .btn-gold:hover { filter: brightness(1.08); box-shadow: 0 4px 22px rgba(230, 184, 64, 0.42); }
          .btn-outline {
            background: transparent; color: var(--text);
            border: 1px solid var(--border-2);
          }
          .btn-outline:hover { border-color: var(--gold); color: var(--gold); }
        `}</style>
      </head>
      <body>
        <section className="error-page">
          <div className="error-page-inner">
            <div className="error-icon">
              <FiAlertTriangle />
            </div>
            <div className="error-code">500</div>
            <h1>خطایی در سامانه رخ داده است</h1>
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
      </body>
    </html>
  )
}
