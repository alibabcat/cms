'use client'

import { useEffect, useState } from 'react'
import { restingImage } from './restingImage.js'

export { restingImage }

/**
 * A teacher's picture is their animation only (set in the ERP: GIF / WebP متحرک گذار), never
 * a photo. At rest it shows the animation's own first frame, still; the first hover (or
 * `play`) plays it once, and it stops on its own last frame and stays there. Leaving
 * changes nothing. For visitors who turned motion off (prefers-reduced-motion) the first
 * frame stays. A teacher without an animation shows nothing; callers show their icon.
 *
 * The animation is fetched once per page. Its first frame is drawn from the same bytes
 * (createImageBitmap), and the moving one is made to play once and hold its last frame
 * (playOnce), from a fresh object URL, which is what makes a browser start it from its
 * first frame. Both are stacked in one grid cell (.tp in instructors.css), so the
 * containers' own `img` styling applies to each of them unchanged.
 */

const animations = new Map() // url -> Promise<{ blob, still, ms }>

/** The animation's first frame as a still image's object URL; '' when the browser cannot draw it. */
async function firstFrame(blob) {
  try {
    const frame = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = frame.width
    canvas.height = frame.height
    canvas.getContext('2d').drawImage(frame, 0, 0)
    frame.close?.()
    const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    return png ? URL.createObjectURL(png) : ''
  } catch {
    return ''
  }
}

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
        const type = isWebp(bytes) ? 'image/webp' : 'image/gif'
        return firstFrame(new Blob([bytes], { type })).then((still) => ({ blob: new Blob([playOnce(bytes)], { type }), still, ms: animationDuration(bytes) }))
      })
      .catch((e) => {
        animations.delete(url)
        throw e
      })
    animations.set(url, loading)
  }
  return animations.get(url)
}

const u24 = (b, at) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)
const u32 = (b, at) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0

/**
 * An animated WebP without the trailing frames that would leave the picture broken when it
 * is held: a last frame drawn right after one that clears its own area (dispose flag) and
 * that does not cover that area again. Looping, such a frame flashes by in a few ms; held,
 * it is all that is left (a teacher's animation exported with a stray patch as its last
 * frame showed only a black blob). The RIFF size is rewritten to match.
 */
export function trimBrokenEnd(bytes) {
  const frames = []
  let at = 12
  while (at + 8 <= bytes.length) {
    const size = u32(bytes, at + 4)
    const end = at + 8 + size + (size & 1)
    if (ascii(bytes, at, 4) === 'ANMF' && at + 24 <= bytes.length) {
      const d = at + 8
      frames.push({
        at,
        end,
        x: u24(bytes, d) * 2,
        y: u24(bytes, d + 3) * 2,
        w: u24(bytes, d + 6) + 1,
        h: u24(bytes, d + 9) + 1,
        dispose: (bytes[d + 15] & 1) === 1,
      })
    }
    at = end
  }
  let keep = frames.length
  while (keep >= 2) {
    const last = frames[keep - 1]
    const before = frames[keep - 2]
    const covers = last.x <= before.x && last.y <= before.y && last.x + last.w >= before.x + before.w && last.y + last.h >= before.y + before.h
    if (!before.dispose || covers) break
    keep--
  }
  if (keep === frames.length) return bytes
  const cut = frames[keep].at
  // Trailing chunks after the frames (EXIF, XMP) are kept.
  const tail = bytes.subarray(frames[frames.length - 1].end)
  const out = new Uint8Array(cut + tail.length)
  out.set(bytes.subarray(0, cut))
  out.set(tail, cut)
  const riff = out.length - 8
  out[4] = riff & 0xff
  out[5] = (riff >> 8) & 0xff
  out[6] = (riff >> 16) & 0xff
  out[7] = (riff >>> 24) & 0xff
  return out
}

/**
 * The animation's bytes, made to play once and stop on the last frame: an animated WebP's
 * loop count (ANIM chunk, 2 bytes after its background colour) set to 1, without a broken
 * last frame (trimBrokenEnd), a GIF's NETSCAPE2.0 looping block taken out. Anything else
 * comes back unchanged.
 */
export function playOnce(bytes) {
  const out = isWebp(bytes) ? trimBrokenEnd(bytes).slice() : bytes.slice()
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


export default function TeacherPhoto({ teacher, alt = '', loading, play = false }) {
  const gif = restingImage(teacher)
  const [still, setStill] = useState('')
  const [moving, setMoving] = useState('')
  const [movingShown, setMovingShown] = useState(false)
  // Set on the first hover (or `play`) and never cleared: leaving changes nothing.
  const [started, setStarted] = useState(false)
  useEffect(() => { if (play) setStarted(true) }, [play])

  // The first frame, at rest.
  useEffect(() => {
    setStill('')
    setMoving('')
    setMovingShown(false)
    if (!gif) return
    let cancelled = false
    loadAnimation(gif).then(({ still: url }) => { if (!cancelled) setStill(url) }).catch(() => {})
    return () => { cancelled = true }
  }, [gif])

  // Once started: the animation, once, from its first frame; it holds its last.
  useEffect(() => {
    if (!started || !gif) return
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let cancelled = false
    loadAnimation(gif).then(({ blob }) => { if (!cancelled) setMoving(URL.createObjectURL(blob)) }).catch(() => {})
    return () => { cancelled = true }
  }, [started, gif])

  if (!gif) return null
  const shown = () => setMovingShown(true)
  return (
    <span className="tp" onPointerEnter={() => setStarted(true)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- blob: URLs drawn from the ERP animation */}
      {still && <img src={still} alt={movingShown ? '' : alt} aria-hidden={movingShown || undefined} loading={loading} className={movingShown ? 'tp-wait' : undefined} />}
      {moving && (
        // eslint-disable-next-line @next/next/no-img-element -- blob: URL of the play-once animation
        <img
          src={moving}
          alt={movingShown ? alt : ''}
          className={movingShown ? undefined : 'tp-wait'}
          ref={(el) => { if (el?.complete && el.naturalWidth) shown() }}
          onLoad={shown}
        />
      )}
    </span>
  )
}
