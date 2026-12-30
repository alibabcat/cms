import { notFound } from 'next/navigation'
import { FiUser, FiCalendar, FiTag } from 'react-icons/fi'
import { getArticles, getArticleBySlug, articleTags } from '@/lib/articles.js'
import { pageMetadata, breadcrumbJsonLd, absoluteUrl, SITE_URL, SITE_NAME, DEFAULT_OG_IMAGE } from '@/lib/seo.js'
import JsonLd from '@/components/JsonLd.jsx'
import { Reveal } from '@/components/Reveal.jsx'
import Image from 'next/image'
import { ArticleImage, ArticleVideo } from '@/components/ArticleMedia.jsx'
import { renderLexical } from '@/lib/lexical-render.mjs'

// Known articles prerender; one written in /admin later renders on first visit, and
// every page refreshes within a minute of an edit.
export const revalidate = 60
export const dynamicParams = true

export async function generateStaticParams() {
  return (await getArticles()).map((a) => ({ slug: a.slug }))
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const article = await getArticleBySlug(slug)
  if (!article) return { title: 'مقاله یافت نشد' }
  return {
    ...pageMetadata({
      title: article.seoTitle || article.title,
      description: article.seoDescription || article.excerpt,
      path: `/articles/${article.slug}`,
      image: article.ogImage || article.cover,
      type: 'article',
      openGraph: {
        publishedTime: article.createdAt,
        modifiedTime: article.updatedAt || article.createdAt,
        authors: article.author ? [article.author] : undefined,
        tags: articleTags(article),
      },
    }),
    authors: article.author ? [{ name: article.author }] : undefined,
    keywords: articleTags(article),
  }
}

/** Article + breadcrumb structured data, so search results can show the date, author and path. */
function articleJsonLd(article) {
  const path = `/articles/${encodeURIComponent(article.slug)}`
  const url = `${SITE_URL}${path}`
  return [
    {
      '@type': 'Article',
      '@id': `${url}#article`,
      mainEntityOfPage: url,
      url,
      headline: article.title,
      description: article.excerpt || undefined,
      image: [absoluteUrl(article.cover || DEFAULT_OG_IMAGE)],
      datePublished: article.createdAt,
      dateModified: article.updatedAt || article.createdAt,
      author: article.author ? { '@type': 'Organization', name: article.author } : undefined,
      publisher: { '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/`, logo: absoluteUrl(DEFAULT_OG_IMAGE) },
      keywords: articleTags(article)?.join('، '),
      inLanguage: 'fa-IR',
    },
    breadcrumbJsonLd([
      ['مقالات آموزشی', '/articles'],
      [article.title, path],
    ]),
  ]
}

export default async function ArticlePage({ params }) {
  const { slug } = await params
  const article = await getArticleBySlug(slug)
  if (!article) notFound()

  // An MDX article brings its compiled body (`Content`); one from /admin, Lexical JSON.
  const { Content } = article
  const date = new Date(article.createdAt).toLocaleDateString('fa-IR')

  return (
    <>
      <JsonLd data={articleJsonLd(article)} />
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
              <time dateTime={article.createdAt}>{date}</time>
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
              <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', maxHeight: 420 }}>
                <Image src={article.cover} alt={article.title} fill priority sizes="(max-width: 860px) 100vw, 860px" unoptimized={/^https?:\/\//i.test(article.cover)} style={{ objectFit: 'cover' }} />
              </div>
            </Reveal>
          )}
          <Reveal className="content article-body">
            {Content ? <Content /> : renderLexical(article.contentJson, { Image: ArticleImage, Video: ArticleVideo })}
          </Reveal>
        </div>
      </section>
    </>
  )
}
