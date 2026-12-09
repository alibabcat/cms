'use client'

import Link from '@/components/HoverPrefetchLink.jsx'
import { usePathname } from 'next/navigation'

/**
 * Drop-in replacement for react-router's <NavLink>: adds the `active` class
 * (which globals.css styles) when the current route matches.
 * `exact` mirrors react-router's `end` prop.
 */
export default function NavLink({ href, exact = false, className = '', children, ...rest }) {
  const pathname = usePathname()
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
  const cls = [className, active ? 'active' : ''].filter(Boolean).join(' ')
  return (
    <Link href={href} className={cls || undefined} {...rest}>
      {children}
    </Link>
  )
}
