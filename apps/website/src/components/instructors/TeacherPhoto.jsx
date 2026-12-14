'use client'

import { useEffect, useRef, useState } from 'react'
import { cardImage } from '@/components/instructors/labels.js'

/**
 * A teacher's photo that comes alive: the normal photo at rest; the first hover (or `play`)
 * starts the transition animation, which plays once to the end, and the pose photo then
 * stays. Leaving does nothing: the animation is not cut short and the photo does not go
 * back. All three are set in the ERP (تصویر عادی، تصویر ژست، GIF / WebP متحرک گذار).
 * Without a pose photo it is a plain image; without an animation the pose replaces the
 * normal photo directly, as it does for visitors who turned motion off
 * (prefers-reduced-motion).
 *
 * A switch to a different picture (straight to the pose, or back to the normal photo when
 * `play` turns off without a hover) is a short crossfade: the new image waits until it has loaded, then fades in over
 * the old one, which fades out and is dropped. Where the pictures meet frame for frame
 * (the normal photo is the animation's first frame, the pose its last) the switch is a cut,
 * made once the new image has loaded: a crossfade of two transparent copies of one
 * picture dims it for a moment. The animation is made to play once and hold its last frame
 * (playOnce), so the cut to the pose never catches it starting over. The images are stacked in one grid cell (.tp in instructors.css), so the
 * containers' own `img` styling applies to each of them unchanged. The animation (an
 * animated GIF or WebP) is fetched once per page and replayed from a fresh object URL,
 * which is what makes a browser start it from its first frame again; its length is read
 * from its own frame durations.
 */

const animations = new Map() // url -> Promise<{ blob, ms }>

/** The crossfade's length; .tp-in / .tp-out in instructors.css use the same. */
export const FADE_MS = 280

const isWebp = (bytes) => bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP'
const ascii = (bytes, at, n) => String.fromCharCode(...bytes.subarray(at, at + n))

/** An animation's length in ms, from its own bytes: an animated WebP or a GIF. */
export function animationDuration(bytes) {
  return isWebp(bytes) ? webpDuration(bytes) : gifDuration(bytes)
}

function loadAnimation(url) {
  if (!animations.has(url)) {
    const loading = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`animation ${res.status}`)
        return res.arrayBuffer()
      })
      .then((buf) => {
        const bytes = new Uint8Array(buf)
        return { blob: new Blob([playOnce(bytes)], { type: isWebp(bytes) ? 'image/webp' : 'image/gif' }), ms: animationDuration(bytes) }
      })
      .catch((e) => {
        animations.delete(url)
        throw e
      })
    animations.set(url, loading)
  }
  return animations.get(url)
}

/**
 * The animation's bytes, made to play once and stop on the last frame: an animated WebP's
 * loop count (ANIM chunk, 2 bytes after its background colour) set to 1, a GIF's
 * NETSCAPE2.0 looping block taken out. Anything else comes back unchanged.
 */
export function playOnce(bytes) {
  const out = bytes.slice()
  if (isWebp(out)) {
    let at = 12
    while (at + 8 <= out.length) {
      const size = out[at + 4] | (out[at + 5] << 8) | (out[at + 6] << 16) | (out[at + 7] << 24)
      if (size < 0) break
      if (ascii(out, at, 4) === 'ANIM' && at + 14 <= out.length) {
        out[at + 12] = 1
        out[at + 13] = 0
        break
      }
      at += 8 + size + (size & 1)
    }
    return out
  }
  for (let i = 0; i + 19 <= out.length; i++) {
    if (out[i] === 0x21 && out[i + 1] === 0xff && out[i + 2] === 0x0b && ascii(out, i + 3, 11) === 'NETSCAPE2.0' && out[i + 14] === 0x03 && out[i + 18] === 0x00) {
      const once = new Uint8Array(out.length - 19)
      once.set(out.subarray(0, i))
      once.set(out.subarray(i + 19), i)
      return once
    }
  }
  return out
}

/**
 * An animated WebP's length in ms: the sum of its ANMF frames' durations (24-bit, at byte
 * 12 of each frame). Chunks are walked by their sizes, padded to even. 0 for a still WebP.
 */
export function webpDuration(bytes) {
  let ms = 0
  let at = 12
  while (at + 8 <= bytes.length) {
    const size = bytes[at + 4] | (bytes[at + 5] << 8) | (bytes[at + 6] << 16) | (bytes[at + 7] << 24)
    if (size < 0) break
    if (ascii(bytes, at, 4) === 'ANMF' && at + 8 + 15 <= bytes.length) {
      const d = at + 8 + 12
      ms += bytes[d] | (bytes[d + 1] << 8) | (bytes[d + 2] << 16)
    }
    at += 8 + size + (size & 1)
  }
  return ms
}

/** A GIF's length in ms: the sum of its frames' delays (under 2 hundredths counts as 10, as browsers play it). */
export function gifDuration(bytes) {
  let hundredths = 0
  let frames = 0
  for (let i = 0; i + 5 < bytes.length; i++) {
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) {
      const delay = bytes[i + 4] | (bytes[i + 5] << 8)
      hundredths += delay < 2 ? 10 : delay
      frames++
      i += 7
    }
  }
  return frames ? hundredths * 10 : 0
}

/** The photo shown at rest: the normal photo when the teacher has a pose to move to, else the card image. */
export const restingImage = (t) => (t?.poseUrl ? t.portraitUrl || cardImage(t) : cardImage(t || {}))

export default function TeacherPhoto({ teacher, image, alt = '', loading, play = false }) {
  const normal = image || restingImage(teacher)
  const pose = teacher?.poseUrl || ''
  const gif = pose ? teacher?.transitionGifUrl || '' : ''
  // Set on the first hover and never cleared: leaving changes nothing.
  const [hovered, setHovered] = useState(false)
  // What to show, and whether to crossfade to it (false: a cut, where the pictures meet).
  const [want, setWant] = useState({ src: normal, fade: true })
  const src = want.src
  const show = (next, fade = true) => setWant((w) => (w.src === next && w.fade === fade ? w : { src: next, fade }))
  const active = Boolean(pose) && (play || hovered)

  useEffect(() => {
    if (!active) {
      show(normal)
      return
    }
    let cancelled = false
    let timer
    let objectUrl
    new Image().src = pose // ready for the end of the animation, so it does not flash
    const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!gif || still) {
      show(pose)
      return
    }
    loadAnimation(gif)
      .then(({ blob, ms }) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        show(objectUrl, false)
        // A little past the end: the animation holds its last frame, and it starts once painted.
        timer = setTimeout(() => !cancelled && show(pose, false), (ms || 1200) + 150)
      })
      .catch(() => !cancelled && show(pose))
    return () => {
      cancelled = true
      clearTimeout(timer)
      // Kept until the animation has faded out.
      if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), FADE_MS + 500)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- show is a stable setter wrapper
  }, [active, normal, pose, gif])

  // The stacked images: the last ready one is shown; one still loading waits unseen on top.
  const [layers, setLayers] = useState(() => [{ key: 0, src: normal, ready: true }])
  const nextKey = useRef(1)

  useEffect(() => {
    if (!want.src) return
    setLayers((ls) => (ls[ls.length - 1]?.src === want.src ? ls : [...ls.slice(-2), { key: nextKey.current++, src: want.src, fade: want.fade, ready: false }]))
  }, [want])

  /** Drops every layer under `key`, once it has faded in. */
  const settle = (key) => setLayers((ls) => {
    const i = ls.findIndex((l) => l.key === key)
    return i > 0 ? ls.slice(i) : ls
  })
  const ready = (key) => {
    setLayers((ls) => {
      const i = ls.findIndex((l) => l.key === key && !l.ready)
      if (i < 0) return ls
      const done = ls.map((l) => (l.key === key ? { ...l, ready: true } : l))
      return ls[i].fade ? done : done.slice(i) // a cut: the layers under it go at once
    })
    setTimeout(() => settle(key), FADE_MS + 200) // in case animationend never comes (animations off)
  }

  if (!src) return null
  let shown = -1
  layers.forEach((l, i) => { if (l.ready) shown = i })
  return (
    <span className="tp" onPointerEnter={() => setHovered(true)}>
      {layers.map((l, i) => {
        const cls = !l.ready ? 'tp-wait' : i < shown ? 'tp-out' : i > 0 && l.fade ? 'tp-in' : undefined
        return (
          // eslint-disable-next-line @next/next/no-img-element -- ERP images through /erp-media, and a blob: URL for the animation
          <img
            key={l.key}
            src={l.src}
            alt={i === shown ? alt : ''}
            aria-hidden={i === shown ? undefined : true}
            loading={loading}
            className={cls}
            ref={l.ready ? undefined : (el) => { if (el?.complete && el.naturalWidth) ready(l.key) }}
            onLoad={l.ready ? undefined : () => ready(l.key)}
            onError={l.ready ? undefined : () => ready(l.key)}
            onAnimationEnd={cls === 'tp-in' ? () => settle(l.key) : undefined}
          />
        )
      })}
    </span>
  )
}
