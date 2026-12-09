// Site-wide crawl block. This is the beta deployment and nothing on it should
// reach a search index.
//
// robots.txt only stops well-behaved crawlers from *fetching* pages — a URL
// linked from somewhere else can still be indexed without ever being crawled.
// The `noindex` in the root layout's metadata is what actually keeps pages out
// of results, so the two belong together; dropping either one leaks.
export default function robots() {
  return {
    rules: { userAgent: '*', disallow: '/' },
  }
}
