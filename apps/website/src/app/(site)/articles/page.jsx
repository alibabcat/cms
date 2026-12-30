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

// Articles written in /admin appear within a minute, without a rebuild.
export const revalidate = 60

export default async function ArticlesPage() {
  const articles = await getArticles()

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
              {articles.map((a) => <ArticleCard key={a.slug} article={a} />)}
            </RevealGroup>
          )}
        </div>
      </section>
    </>
  )
}
