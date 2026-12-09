'use client'

import Link from 'next/link'
import { useState } from 'react'

/**
 * Next's default viewport prefetch can cost bandwidth on link-heavy pages.
 * Keep automatic prefetch off until the visitor shows intent by hovering or
 * keyboard-focusing the link. `true` is deliberate: unlike the default, it
 * also prefetches this site's dynamic routes before the click.
 */
export default function HoverPrefetchLink({
  href,
  children,
  onMouseEnter,
  onFocus,
  onTouchStart,
  ...props
}) {
  const [active, setActive] = useState(false)
  const activate = () => setActive(true)

  return (
    <Link
      href={href}
      {...props}
      prefetch={active ? true : false}
      onMouseEnter={(event) => {
        activate()
        onMouseEnter?.(event)
      }}
      onFocus={(event) => {
        activate()
        onFocus?.(event)
      }}
      onTouchStart={(event) => {
        activate()
        onTouchStart?.(event)
      }}
    >
      {children}
    </Link>
  )
}
