/**
 * An on-page video: nothing heavier than the poster loads until the visitor presses
 * play (`preload="none"`), it never starts by itself, and captions are offered when
 * a .vtt is given.
 */
export default function VideoPlayer({ src, poster, captions, title, className = '', style }) {
  if (!src) return null
  return (
    <video
      className={`video-player ${className}`}
      src={src}
      poster={poster || undefined}
      controls
      preload="none"
      playsInline
      aria-label={title || 'ویدئو'}
      style={{ width: '100%', aspectRatio: '16 / 9', borderRadius: 14, background: '#000', ...style }}
    >
      {captions && <track kind="captions" src={captions} srcLang="fa" label="فارسی" default />}
    </video>
  )
}
