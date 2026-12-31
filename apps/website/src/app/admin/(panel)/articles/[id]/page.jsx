import ArticleEditPage from '@/admin/ArticleEditPage.jsx'

export const metadata = { title: 'ویرایش مقاله' }

export default async function Page({ params }) {
  const { id } = await params
  return <ArticleEditPage id={id} />
}
