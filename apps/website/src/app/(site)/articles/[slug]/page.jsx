import { notFound } from 'next/navigation'
import { FiUser, FiCalendar, FiTag } from 'react-icons/fi'
import { getArticles, getArticleBySlug } from '@/lib/articles.js'
import { Reveal } from '@/components/Reveal.jsx'

// The whole catalogue is known at build time, so every article prerenders.
export function generateStaticParams() {
  return getArticles().map((a) => ({ slug: a.slug }))
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const article = getArticleBySlug(slug)
  if (!article) return { title: 'مقاله یافت نشد' }
  return {
    title: article.title,
    description: article.excerpt || undefined,
    authors: article.author ? [{ name: article.author }] : undefined,
    keywords: article.tags || undefined,
    openGraph: {
      title: article.title,
      description: article.excerpt || undefined,
      type: 'article',
      publishedTime: article.createdAt,
      images: article.cover ? [article.cover] : undefined,
    },
  }
}

export default async function ArticlePage({ params }) {
  const { slug } = await params
  const article = getArticleBySlug(slug)
  if (!article) notFound()

  // `Content` is the compiled body of the article's .mdx file.
  const { Content } = article
  const date = new Date(article.createdAt).toLocaleDateString('fa-IR')

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <h1>{article.title}</h1>
          <p className="muted-sub mt-1" style={{ fontSize: 13.5, display: 'flex', flexWrap: 'wrap', gap: '4px 12px', justifyContent: 'center', alignItems: 'center' }}>
            <span>
              <FiUser style={{ verticalAlign: -2, marginInlineEnd: 4 }} />
              {article.author}
            </span>
            <span>
              <FiCalendar style={{ verticalAlign: -2, marginInlineEnd: 4 }} />
              {date}
            </span>
            {article.tags && (
              <span>
                <FiTag style={{ verticalAlign: -2, marginInlineEnd: 4 }} />
                {article.tags}
              </span>
            )}
          </p>
        </div>
      </section>
      <section className="section">
        <div className="container" style={{ maxWidth: 860 }}>
          {article.cover && (
            <Reveal style={{ marginBottom: 28, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)' }}>
              <img src={article.cover} alt={article.title} style={{ width: '100%', maxHeight: 420, objectFit: 'cover', display: 'block' }} />
            </Reveal>
          )}
          <Reveal className="content">
            <Content />
          </Reveal>
        </div>
      </section>
    </>
  )
}
