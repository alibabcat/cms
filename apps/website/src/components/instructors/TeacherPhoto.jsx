'use client'

import { useEffect, useState } from 'react'
import { cardImage } from '@/components/instructors/labels.js'

/**
 * A teacher's photo that comes alive: the normal photo at rest; on hover (or while `play`
 * is on) the transition animation plays once, then the pose photo stays until the pointer
 * leaves. All three are set in the ERP (تصویر عادی، تصویر ژست، GIF / WebP متحرک گذار).
 * Without a pose photo it is a plain image; without an animation the pose replaces the
 * normal photo directly, as it does for visitors who turned motion off
 * (prefers-reduced-motion).
 *
 * One <img>, so the containers' own `img` styling applies unchanged. The animation (an
 * animated GIF or WebP) is fetched once per page and replayed from a fresh object URL,
 * which is what makes a browser start it from its first frame again; its length is read
 * from its own frame durations.
 */

const animations = new Map() // url -> Promise<{ blob, ms }>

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
        return { blob: new Blob([buf], { type: isWebp(bytes) ? 'image/webp' : 'image/gif' }), ms: animationDuration(bytes) }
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
  const [hover, setHover] = useState(false)
  const [src, setSrc] = useState(normal)
  const active = Boolean(pose) && (play || hover)

  useEffect(() => {
    if (!active) {
      setSrc(normal)
      return
    }
    let cancelled = false
    let timer
    let objectUrl
    new Image().src = pose // ready for the end of the animation, so it does not flash
    const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!gif || still) {
      setSrc(pose)
      return
    }
    loadAnimation(gif)
      .then(({ blob, ms }) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setSrc(objectUrl)
        timer = setTimeout(() => !cancelled && setSrc(pose), ms || 1200)
      })
      .catch(() => !cancelled && setSrc(pose))
    return () => {
      cancelled = true
      clearTimeout(timer)
      if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
    }
  }, [active, normal, pose, gif])

  if (!src) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ERP images through /erp-media, and a blob: URL for the animation
    <img
      src={src}
      alt={alt}
      loading={loading}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
    />
  )
}
