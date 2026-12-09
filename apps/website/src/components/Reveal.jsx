'use client'

import { Children } from 'react'
import { motion, useReducedMotion } from 'motion/react'

/**
 * Scroll-reveal primitives built on Framer Motion (the `motion` package).
 *
 * Both components animate on the vertical axis only. A horizontal slide would
 * have to be mirrored for this RTL site; `y` reads the same in both directions,
 * so there is nothing to flip.
 *
 * They are Client Components, but their children are not: a Server Component
 * page can wrap server-rendered markup in <Reveal> and it stays server-rendered.
 *
 * Every animated element carries `data-reveal`, which the root layout's
 * <noscript> block targets: the prerendered HTML ships at opacity 0, so without
 * JS to hydrate and observe it the content would never become visible.
 */

// The same curve the liquid-glass animations in globals.css use.
const EASE = [0.16, 1, 0.3, 1]
const DISTANCE = 24

// Fire slightly before the element reaches the viewport edge, and never replay.
const VIEWPORT = { once: true, amount: 0.15, margin: '0px 0px -80px' }

/**
 * Fade-and-rise a single block as it scrolls into view.
 *
 * `as` keeps the animated element the real tag ("section", "ul", ...) so the
 * site's element- and class-based CSS still matches; the default is a div.
 */
export function Reveal({ children, as = 'div', delay = 0, className, style, ...rest }) {
  const reduce = useReducedMotion()
  const Tag = motion[as]

  return (
    <Tag
      data-reveal=""
      className={className}
      style={style}
      initial={{ opacity: 0, y: reduce ? 0 : DISTANCE }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={VIEWPORT}
      transition={{ duration: 0.55, delay, ease: EASE }}
      {...rest}
    >
      {children}
    </Tag>
  )
}

const container = (step) => ({
  hidden: {},
  show: { transition: { staggerChildren: step } },
})

const item = (reduce) => ({
  hidden: { opacity: 0, y: reduce ? 0 : DISTANCE },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
})

/**
 * Reveal a list one child after another.
 *
 * This replaces the wrapper it staggers — pass the grid's own className — and
 * wraps each child in a `.reveal-item`, which becomes the grid/flex item in the
 * child's place and stretches the card back to full size (see globals.css).
 */
export function RevealGroup({ children, as = 'div', step = 0.08, className, style, ...rest }) {
  const reduce = useReducedMotion()
  const Tag = motion[as]
  const variants = item(reduce)

  return (
    <Tag
      className={className}
      style={style}
      variants={container(step)}
      initial="hidden"
      whileInView="show"
      viewport={VIEWPORT}
      {...rest}
    >
      {/* Children.map, not children.map — the children of a hand-written list
          are not an array, and it keys the wrappers off the originals. */}
      {Children.map(children, (child) => (
        <motion.div data-reveal="" className="reveal-item" variants={variants}>
          {child}
        </motion.div>
      ))}
    </Tag>
  )
}
