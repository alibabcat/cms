import { notFound } from 'next/navigation'
import { getEventBySlugAll } from '@/lib/courses.js'
import EventDetailView from '@/components/EventDetailView.jsx'

// A gathering comes from the ERP, so its page renders on request (the site layout is dynamic).

export async function generateMetadata({ params }) {
  const { slug } = await params
  const event = await getEventBySlugAll(slug)
  if (!event) return { title: 'دورهمی یافت نشد' }
  return {
    title: event.title,
    description: event.excerpt || undefined,
    openGraph: {
      title: event.title,
      description: event.excerpt || undefined,
      type: 'article',
      images: event.image ? [event.image] : undefined,
    },
  }
}

export default async function GatheringPage({ params }) {
  const { slug } = await params
  const event = await getEventBySlugAll(slug)
  if (!event) notFound()
  return <EventDetailView event={event} />
}
