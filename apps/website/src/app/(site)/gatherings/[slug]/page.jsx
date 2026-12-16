import { pageMetadata, breadcrumbJsonLd, absoluteUrl, SITE_URL, SITE_NAME } from '@/lib/seo.js'
import JsonLd from '@/components/JsonLd.jsx'
import { notFound } from 'next/navigation'
import { getEventBySlugAll } from '@/lib/courses.js'
import EventDetailView from '@/components/EventDetailView.jsx'

// A gathering comes from the ERP, so its page renders on request (the site layout is dynamic).

export async function generateMetadata({ params }) {
  const { slug } = await params
  const event = await getEventBySlugAll(slug)
  if (!event) return { title: 'دورهمی یافت نشد' }
  return pageMetadata({
    title: event.title,
    description: event.excerpt || event.tagline,
    path: `/gatherings/${event.slug}`,
    image: event.image,
  })
}

/** schema.org Event; search engines only accept one with a start date. */
function eventJsonLd(event) {
  const path = `/gatherings/${encodeURIComponent(event.slug)}`
  const url = `${SITE_URL}${path}`
  const crumbs = breadcrumbJsonLd([
    ['دورهمی کیاوش', '/gatherings'],
    [event.title, path],
  ])
  if (!event.startsAt) return [crumbs]
  return [
    {
      '@type': 'Event',
      '@id': `${url}#event`,
      name: event.title,
      description: event.excerpt || event.tagline || undefined,
      url,
      image: event.image ? [absoluteUrl(event.image)] : undefined,
      startDate: event.startsAt,
      endDate: event.endsAt || undefined,
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      inLanguage: 'fa-IR',
      location: {
        '@type': 'Place',
        name: event.city || 'تهران',
        address: { '@type': 'PostalAddress', addressLocality: event.city || 'تهران', addressCountry: 'IR' },
      },
      organizer: { '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/` },
      offers:
        event.price > 0
          ? {
              '@type': 'Offer',
              // Amounts are in toman; schema.org wants an ISO currency, and IRR is rials.
              price: event.price * 10,
              priceCurrency: 'IRR',
              url,
              availability: event.soldOut ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
            }
          : undefined,
    },
    crumbs,
  ]
}

export default async function GatheringPage({ params }) {
  const { slug } = await params
  const event = await getEventBySlugAll(slug)
  if (!event) notFound()
  return (
    <>
      <JsonLd data={eventJsonLd(event)} />
      <EventDetailView event={event} />
    </>
  )
}
