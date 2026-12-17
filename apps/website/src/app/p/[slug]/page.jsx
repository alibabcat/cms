import { permanentRedirect } from 'next/navigation'

// The links page moved from /p/<address> to /<address> (app/[slug]); old links and home
// screen shortcuts land there.
export default async function Page({ params }) {
  const { slug } = await params
  permanentRedirect(`/${encodeURIComponent(slug)}`)
}
