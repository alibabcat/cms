'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { motion, useMotionValueEvent, useScroll, useSpring } from 'motion/react'
import PendulumChart from './PendulumChart.jsx'
import css from './landing.module.css'

// three.js loads only where the 3D scene will run.
const Concept3D = dynamic(() => import('./Concept3D.jsx'), { ssr: false })

/** WebGL, no reduced motion, and not a small low-end phone: otherwise the 2D chart. */
function canRender3D() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  if ((navigator.hardwareConcurrency || 8) <= 4 && innerWidth < 768) return false
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

/**
 * The پاندولیسم landing's frame: a viewport-high stage pinned (sticky) behind the
 * page's sections while they scroll past, holding the glowing 3D models of
 * Concept3D.jsx (or the flat chart in PendulumChart.jsx where 3D can't or shouldn't
 * run), plus a chapter rail.
 * The sections arrive as `children` and stay Server Components.
 *
 * `chapters` names the page's sections in order, with the side of the screen the scene
 * takes while each is on screen and the 3D model shown behind it (see Concept3D.jsx).
 */

function ChapterRail({ chapters, progress }) {
  const [active, setActive] = useState(0)
  const fill = useSpring(progress, { stiffness: 120, damping: 24 })
  useMotionValueEvent(progress, 'change', (p) => {
    setActive(Math.min(chapters.length - 1, Math.round(p * (chapters.length - 1))))
  })

  return (
    <nav className={css.rail} aria-label="بخش‌های صفحه">
      <div className={css.railLine}>
        <motion.div className={css.railFill} style={{ scaleY: fill }} />
      </div>
      <ol className={css.railList}>
        {chapters.map((c, i) => (
          <li key={c.id}>
            <a href={`#${c.id}`} className={css.railItem} data-active={i <= active}>
              <span className={css.railDot} />
              <span>{c.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

export default function PendulumLanding({ chapters = [], children }) {
  const root = useRef(null)
  const stage = useRef(null)
  const [inView, setInView] = useState(true)
  const [mode, setMode] = useState(null) // decided in the browser: '3d' | '2d'
  const { scrollYProgress } = useScroll({ target: root, offset: ['start start', 'end end'] })

  useEffect(() => {
    // Hide the rail once the stage has scrolled away (e.g. at the footer).
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting))
    io.observe(stage.current)
    setMode(canRender3D() ? '3d' : '2d')
    return () => io.disconnect()
  }, [])

  return (
    <div ref={root} className="relative">
      <div ref={stage} aria-hidden="true" className="pointer-events-none sticky top-0 h-svh w-full overflow-hidden">
        {mode === '3d' && <Concept3D chapters={chapters} onFail={() => setMode('2d')} />}
        {mode === '2d' && <PendulumChart chapters={chapters} />}
        <div className={css.fadeTop} />
        <div className={css.fadeBottom} />
      </div>
      {chapters.length > 1 && inView && <ChapterRail chapters={chapters} progress={scrollYProgress} />}
      <div className="relative z-10 -mt-[100svh]">{children}</div>
    </div>
  )
}
