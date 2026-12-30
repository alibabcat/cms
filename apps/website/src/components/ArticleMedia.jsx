import Image from 'next/image'

// Files from another host skip the optimizer, as the course cards do.
const isRemote = (src) => /^https?:\/\//i.test(String(src))

/**
 * An image inside an article body: through next/image (resized per screen, WebP/AVIF,
 * lazy, cached), at its stored size so the text does not jump when it loads.
 */
export function ArticleImage({ src, alt, width, height }) {
  return (
    <Image
      src={src}
      alt={alt || ''}
      width={width}
      height={height}
      sizes="(max-width: 860px) 100vw, 800px"
      unoptimized={isRemote(src)}
      style={{ width: '100%', height: 'auto', borderRadius: 10, display: 'block', margin: '1.2em 0' }}
    />
  )
}

/**
 * A video inside an article body. Next.js has no video optimizer; this loads only the
 * metadata until play is pressed, and /uploads serves it with Range and a one-year cache.
 */
export function ArticleVideo({ src, poster }) {
  return (
    <video
      src={src}
      poster={poster || undefined}
      controls
      preload="metadata"
      playsInline
      style={{ width: '100%', borderRadius: 10, display: 'block', margin: '1.2em 0', background: '#000' }}
    />
  )
}
