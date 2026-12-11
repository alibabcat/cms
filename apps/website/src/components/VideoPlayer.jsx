'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { FiSettings, FiCheck } from 'react-icons/fi'
import { track as trackEvent } from '@/lib/track.js'

/** Remembered across videos and visits, so a visitor on a slow line picks once. */
const QUALITY_KEY = 'kiawosch.videoQuality'
/** Tells the other players on the page that the visitor picked a quality. */
const QUALITY_EVENT = 'kiawosch:video-quality'
const STANDARD = [2160, 1440, 1080, 720, 480, 360, 240]

/** «1080p» for a 1080-line (or 1072-line) file: the nearest standard height. */
function qualityOfHeight(h) {
  if (!h) return ''
  const near = STANDARD.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a))
  return `${near}p`
}

function rememberedQuality() {
  try {
    return localStorage.getItem(QUALITY_KEY) || ''
  } catch {
    return ''
  }
}

/**
 * An on-page video: nothing heavier than the poster loads until the visitor presses
 * play (`preload="none"`), it never starts by itself, and captions are offered when
 * a .vtt is given.
 *
 * `sources` ([{ quality: '720p', url }], best first) are other resolutions of `src`;
 * with any, a «کیفیت» menu switches between them and keeps the playback position.
 * `src` is listed by its own resolution once it has loaded («اصلی» until then), unless
 * it is one of them. Picking a quality applies to the other players on the page that
 * have not started yet, and to later visits.
 *
 * `track` ({ videoId, instructor, courseId }) records the first play and the end of the
 * video for the «الان وقتشه» report (BI-04, SV-10); without it nothing is recorded.
 */
export default function VideoPlayer({ src, sources = [], poster, captions, title, className = '', style, track }) {
  const options = useMemo(() => {
    const list = (Array.isArray(sources) ? sources : []).filter((s) => s?.url && s?.quality)
    if (src && !list.some((s) => s.url === src)) list.unshift({ quality: '', url: src })
    return list
  }, [src, sources])
  const [current, setCurrent] = useState(options[0]?.url || '')
  const [open, setOpen] = useState(false)
  // The main file's resolution, read from the video itself once it has loaded.
  const [mainQuality, setMainQuality] = useState('')
  const videoRef = useRef(null)
  const menuRef = useRef(null)
  // A play and a finish are counted once per page view, not on every pause and resume.
  const sent = useRef({ play: false, complete: false })
  const record = (kind) => {
    if (!track?.videoId || sent.current[kind]) return
    sent.current[kind] = true
    trackEvent(kind === 'play' ? 'video_play' : 'video_complete', track)
  }

  // Start on the quality this visitor chose before, when this video has it.
  useEffect(() => {
    const q = rememberedQuality()
    const match = q && options.find((o) => o.quality === q)
    setCurrent(match ? match.url : options[0]?.url || '')
  }, [options])

  // Another player switched quality: follow it if this one has not started.
  useEffect(() => {
    const follow = (e) => {
      const v = videoRef.current
      if (!v || !v.paused || v.currentTime > 0) return
      const match = options.find((o) => o.quality === e.detail)
      if (match) setCurrent(match.url)
    }
    window.addEventListener(QUALITY_EVENT, follow)
    return () => window.removeEventListener(QUALITY_EVENT, follow)
  }, [options])

  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !menuRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  function choose(option) {
    setOpen(false)
    const quality = option.quality || mainQuality
    try {
      if (quality) localStorage.setItem(QUALITY_KEY, quality)
    } catch {}
    if (quality) window.dispatchEvent(new CustomEvent(QUALITY_EVENT, { detail: quality }))
    if (option.url === current) return
    const v = videoRef.current
    // Same moment, same playing state, in the new resolution.
    const at = v?.currentTime || 0
    const wasPlaying = v ? !v.paused && !v.ended : false
    setCurrent(option.url)
    if (!v) return
    const resume = () => {
      v.removeEventListener('loadedmetadata', resume)
      if (at) v.currentTime = at
      if (wasPlaying) v.play().catch(() => {})
    }
    v.addEventListener('loadedmetadata', resume)
    // Once something has played, load the new file now; before that, play loads it.
    if (at || wasPlaying) {
      v.preload = 'metadata'
      requestAnimationFrame(() => v.load())
    }
  }

  if (!current) return null
  const active = options.find((o) => o.url === current)
  const label = (o) => o.quality || mainQuality || 'اصلی'

  return (
    <div className={`video-player ${className}`} style={{ position: 'relative', ...style }}>
      <video
        ref={videoRef}
        src={current}
        poster={poster || undefined}
        controls
        preload="none"
        playsInline
        aria-label={title || 'ویدئو'}
        // Recorded here with its teacher (record above); lib/site-tracking.js skips it.
        data-tracked={track?.videoId ? '' : undefined}
        onPlay={() => record('play')}
        onEnded={() => record('complete')}
        onLoadedMetadata={(e) => {
          if (!options.find((o) => o.url === current)?.quality) setMainQuality(qualityOfHeight(e.currentTarget.videoHeight))
        }}
        style={{ display: 'block', width: '100%', aspectRatio: '16 / 9', borderRadius: 14, background: '#000' }}
      >
        {captions && <track kind="captions" src={captions} srcLang="fa" label="فارسی" default />}
      </video>

      {options.length > 1 && (
        <div className="vp-quality" ref={menuRef}>
          <button
            type="button"
            className="vp-quality-btn"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={`کیفیت ویدئو: ${label(active || options[0])}`}
            onClick={() => setOpen(!open)}
          >
            <FiSettings aria-hidden="true" /> <span>{label(active || options[0])}</span>
          </button>
          {open && (
            <ul className="vp-quality-menu" role="menu" aria-label="کیفیت ویدئو">
              {options.map((o) => (
                <li key={o.url} role="none">
                  <button type="button" role="menuitemradio" aria-checked={o.url === current} onClick={() => choose(o)}>
                    <span dir="ltr">{label(o)}</span>
                    {o.url === current && <FiCheck aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
