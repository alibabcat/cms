/**
 * schema.org structured data for search engines. `<` is escaped so text from
 * the ERP or an article cannot close the script tag.
 */
export default function JsonLd({ data }) {
  const graph = (Array.isArray(data) ? data : [data]).filter(Boolean)
  if (!graph.length) return null
  const json = { '@context': 'https://schema.org', '@graph': graph }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(json).replace(/</g, '\\u003c') }} />
}
