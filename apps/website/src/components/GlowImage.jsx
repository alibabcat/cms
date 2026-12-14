'use client'

import { useEffect, useState } from 'react'
import styles from './GlowImage.module.css'

export const GLOW_VARIANTS = ['aurora', 'liquid', 'pulse', 'rays', 'waves', 'orbit']

/**
 * An image on an animated, blurred backdrop that shrink-wraps the image, so
 * the backdrop follows whatever size the image renders at.
 *
 * - variant: one of GLOW_VARIANTS, or "random" (default) for a new pick on
 *   every mount. The pick happens after hydration (server HTML has no
 *   variant), and the backdrop fades in once it is chosen.
 * - color / darkColor: backdrop colours; default to the site's emerald and
 *   emerald-dark (globals.css).
 * - padding: space between the image and the frame edge (any CSS length).
 * - frameClassName / frameStyle: for the frame; every other prop goes to <img>.
 * - as: the frame's element, 'div' by default; 'span' inside a button or link.
 * - children: shown on the backdrop instead of the <img>, for a picture that is its own
 *   component (the teacher photo with its pose animation, instructors/TeacherPhoto.jsx).
 */
export default function GlowImage({
  as: Frame = 'div',
  variant = 'random',
  color,
  darkColor,
  padding,
  frameClassName = '',
  frameStyle,
  className = '',
  alt = '',
  children,
  ...imgProps
}) {
  const [picked, setPicked] = useState(variant === 'random' ? null : variant)

  useEffect(() => {
    setPicked(variant === 'random'
      ? GLOW_VARIANTS[Math.floor(Math.random() * GLOW_VARIANTS.length)]
      : variant)
  }, [variant])

  const style = { ...frameStyle }
  if (color) style['--glow-color'] = color
  if (darkColor) style['--glow-dark'] = darkColor
  if (padding) style['--glow-pad'] = padding

  return (
    <Frame className={`${styles.frame} ${frameClassName}`} style={style} data-variant={picked || undefined}>
      <i aria-hidden="true" />
      <i aria-hidden="true" />
      <i aria-hidden="true" />
      <i aria-hidden="true" />
      <i aria-hidden="true" className={styles.vignette} />
      {children ?? (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt={alt} className={`${styles.image} ${className}`} {...imgProps} />
      )}
    </Frame>
  )
}
