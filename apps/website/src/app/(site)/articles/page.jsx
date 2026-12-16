import { pageMetadata } from '@/lib/seo.js'
import { getArticles } from '@/lib/articles.js'
import { ArticleCard } from '@/components/Cards.jsx'
import { RevealGroup } from '@/components/Reveal.jsx'

export const metadata = pageMetadata({
  title: 'مقالات آموزشی',
  description:
    'آخرین تحلیل‌ها، آموزش‌ها و نکات کاربردی بازارهای مالی از تیم موسسه کیاوش',
  path: '/articles',
})

export default function ArticlesPage() {
  const articles = getArticles()

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <h1>مقالات آموزشی</h1>
          <p>آخرین تحلیل‌ها، آموزش‌ها و نکات کاربردی بازارهای مالی</p>
        </div>
      </section>
      <section className="section">
        <div className="container">
          {!articles?.length ? (
            <div className="empty">هنوز مقاله‌ای منتشر نشده است</div>
          ) : (
            <RevealGroup className="grid grid-3">
              {articles.map((a) => <ArticleCard key={a.id} article={a} />)}
            </RevealGroup>
          )}
        </div>
      </section>
    </>
  )
}
