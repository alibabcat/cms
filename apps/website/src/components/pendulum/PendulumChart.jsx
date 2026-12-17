'use client'

import { useEffect, useRef } from 'react'

/**
 * The پاندولیسم landing's background: a live candle chart with an RSI pane, drawn
 * flat on a 2D canvas. Each pane ends in a pendulum whose bob *is* that pane's latest
 * value (the last price, the current RSI): no physics, the chart drives the swing, so
 * the pendulum and the chart always agree. The price is generated as a noisy swing
 * around a drifting centre, so the price, its RSI and both pendulums oscillate together.
 *
 * `chapters`: [{ id, side: 'left' | 'right' | 'full', focus?: 'pendulum' | 'rsi' | 'dim' }].
 * As each page section reaches the middle of the viewport, the chart slides to the
 * side its card leaves free and highlights what that section talks about.
 *
 * Time runs left to right, newest candle on the right, like the home page's chart
 * (ChartAnimation.jsx) and every trading platform.
 */

const RSI_LEN = 14
const TICKS = 12 // price ticks per candle
const BAR_SEC = 0.85 // seconds per candle
const SWING_BARS = 24 // about one full swing of the market every this many candles
const KEEP = 400

// [x, width] as shares of the viewport. The left one starts clear of the chapter rail.
const SIDES = { left: [0.085, 0.4], right: [0.56, 0.39], full: [0.11, 0.78] }

// ─── Market ─────────────────────────────────────────────────────────────────

/** A seeded, endless market: the same on every visit. */
export function createMarket(seed = 1405) {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd())
  let phase = 0
  let amp = 1
  let center = 0
  let avgGain = 0
  let avgLoss = 0
  let seen = 0
  const bars = []

  function ticksForBar() {
    const out = []
    for (let k = 0; k < TICKS; k++) {
      phase += ((2 * Math.PI) / (SWING_BARS * TICKS)) * (0.7 + 0.6 * rnd())
      amp = Math.min(1.5, Math.max(0.55, amp + (1 - amp) * 0.004 + gauss() * 0.012))
      center = center * 0.9995 + gauss() * 0.01
      out.push(center + amp * Math.sin(phase) + gauss() * 0.05)
    }
    return out
  }

  /** Wilder's averages after a bar closing at `close`, without storing them. */
  function averages(close) {
    const prev = bars.length ? bars[bars.length - 1].close : close
    const ch = close - prev
    const n = Math.min(seen + 1, RSI_LEN)
    return {
      gain: (avgGain * (n - 1) + Math.max(ch, 0)) / n,
      loss: (avgLoss * (n - 1) + Math.max(-ch, 0)) / n,
    }
  }
  const rsiOf = ({ gain, loss }) => (loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss))

  function commit(ticks) {
    const open = bars.length ? bars[bars.length - 1].close : ticks[0]
    const close = ticks[ticks.length - 1]
    const a = averages(close)
    avgGain = a.gain
    avgLoss = a.loss
    seen++
    bars.push({ open, close, high: Math.max(open, ...ticks), low: Math.min(open, ...ticks), rsi: rsiOf(a) })
    if (bars.length > KEEP) bars.splice(0, bars.length - KEEP)
  }

  for (let i = 0; i < 160; i++) commit(ticksForBar())
  let pending = ticksForBar()

  return {
    bars,
    /** The candle still forming, `t` (0..1) of the way through its time. */
    forming(t) {
      const open = bars[bars.length - 1].close
      const f = Math.min(Math.max(t, 0), 0.9999) * TICKS
      const k = Math.floor(f)
      const from = k === 0 ? open : pending[k - 1]
      const close = from + (pending[k] - from) * (f - k)
      let high = Math.max(open, close)
      let low = Math.min(open, close)
      for (let j = 0; j < k; j++) {
        high = Math.max(high, pending[j])
        low = Math.min(low, pending[j])
      }
      return { open, close, high, low, rsi: rsiOf(averages(close)) }
    },
    advance() {
      commit(pending)
      pending = ticksForBar()
    },
  }
}

// ─── Theme ──────────────────────────────────────────────────────────────────

export function readTheme() {
  const root = document.documentElement
  const cs = getComputedStyle(root)
  const v = (name, fallback) => cs.getPropertyValue(name).trim() || fallback
  return {
    light: root.getAttribute('data-theme') === 'light',
    gold: v('--gold', '#e0b44a'),
    goldLight: v('--gold-light', '#eccb6d'),
    green: v('--green', '#2fbf8f'),
    red: v('--red', '#f87171'),
    text: v('--text', '#f7faf8'),
    muted: v('--muted', '#9fb0a8'),
    grid: v('--border', '#202a26'),
    bg: v('--bg', '#020303'),
    font: getComputedStyle(document.body).fontFamily || 'Tahoma, sans-serif',
  }
}

/** A hex colour (#rgb or #rrggbb) at alpha `a`, for gradient stops. */
function rgba(hex, a) {
  let h = hex.replace('#', '')
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return hex
  const n = parseInt(h, 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`
}

// ─── Scroll → layout ────────────────────────────────────────────────────────

const lookOf = (c) => {
  const [x, w] = SIDES[c?.side] || SIDES.full
  return { x, w, pend: c?.focus === 'pendulum' ? 1 : 0, rsi: c?.focus === 'rsi' ? 1 : 0, dim: c?.focus === 'dim' ? 1 : 0 }
}

/** The layout for the current scroll: blended between two chapters near their border. */
export function targetLook(chapters, H, lookFn = lookOf) {
  const mid = H / 2
  const tops = chapters.map((c) => document.getElementById(c.id)?.getBoundingClientRect().top ?? Infinity)
  let i = 0
  while (i < tops.length - 1 && tops[i + 1] <= mid) i++
  const a = lookFn(chapters[i])
  if (i >= chapters.length - 1 || !Number.isFinite(tops[i + 1])) return a
  const frac = (mid - tops[i]) / Math.max(1, tops[i + 1] - tops[i])
  const e = Math.min(1, Math.max(0, (frac - 0.6) / 0.4))
  const t = e * e * (3 - 2 * e)
  const b = lookFn(chapters[i + 1])
  return Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + (b[k] - a[k]) * t]))
}

// ─── Drawing ────────────────────────────────────────────────────────────────

function pendulum(ctx, { px, py, len, value, color, glow, guide, theme, A }) {
  const dy = Math.max(-0.95 * len, Math.min(0.95 * len, value - py))
  const bx = px - Math.sqrt(len * len - dy * dy)
  const by = py + dy

  // The arc the bob can travel, and the level it swings around.
  ctx.save()
  ctx.setLineDash([3, 5])
  ctx.lineWidth = 1
  ctx.strokeStyle = theme.gold
  ctx.globalAlpha = A(0.22 + 0.5 * guide)
  ctx.beginPath()
  ctx.arc(px, py, len, Math.PI - 1.25, Math.PI + 1.25)
  ctx.stroke()
  ctx.restore()

  // Arm and pivot.
  ctx.globalAlpha = A(0.9)
  ctx.strokeStyle = theme.gold
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(px, py)
  ctx.lineTo(bx, by)
  ctx.stroke()
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(px, py, 4.5, 0, Math.PI * 2)
  ctx.stroke()

  // Bob: a soft halo and a solid disc.
  const r = glow
  const halo = ctx.createRadialGradient(bx, by, 0, bx, by, r * 3.4)
  halo.addColorStop(0, rgba(color, 0.45))
  halo.addColorStop(1, rgba(color, 0))
  ctx.globalAlpha = A(1)
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(bx, by, r * 3.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = color
  ctx.strokeStyle = theme.bg
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(bx, by, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  return { bx, by }
}

function draw(ctx, W, H, market, t, look, theme) {
  const narrow = W < 768
  const A = (a) => a * (1 - 0.6 * look.dim)
  const x0 = narrow ? W * 0.05 : W * look.x
  const w = narrow ? W * 0.86 : W * look.w
  // Phones: the upper half, above the hero card at the bottom.
  const top = narrow ? H * 0.1 : H * 0.14
  // Wide: ends above the hero's stats row.
  const span = (narrow ? H * 0.5 : H * 0.79) - top
  const priceH = span * 0.66
  const rsiTop = top + priceH + span * 0.07
  const rsiH = span - priceH - span * 0.07

  const L = Math.min(priceH * 0.46, w * 0.2)
  const pivotX = x0 + w
  const pivotY = top + priceH / 2
  const plotL = x0
  const plotR = pivotX - L
  const N = Math.max(16, Math.floor((plotR - plotL) / (narrow ? 9 : 13)))
  const step = (plotR - plotL) / N

  const forming = market.forming(t)
  const list = market.bars.slice(-N).concat(forming)
  const xOf = (j) => plotR - (list.length - 1 - j + t) * step

  // Price scale, eased so the chart and the pendulum never jump.
  let lo = Infinity
  let hi = -Infinity
  for (const c of list) {
    lo = Math.min(lo, c.low)
    hi = Math.max(hi, c.high)
  }
  if (look.lo == null) [look.lo, look.hi] = [lo, hi]
  look.lo += (lo - look.lo) * look.ease
  look.hi += (hi - look.hi) * look.ease
  const mid = (look.lo + look.hi) / 2
  const half = Math.max(1e-6, (look.hi - look.lo) / 2)
  const yP = (p) => pivotY - ((p - mid) / half) * L * 0.82
  const yR = (v) => rsiTop + (1 - v / 100) * rsiH

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // Grid.
  ctx.strokeStyle = theme.grid
  ctx.lineWidth = 1
  ctx.globalAlpha = A(theme.light ? 0.9 : 0.7)
  ctx.beginPath()
  for (let i = 0; i <= 4; i++) {
    const y = Math.round(top + (priceH * i) / 4) + 0.5
    ctx.moveTo(plotL, y)
    ctx.lineTo(plotR, y)
  }
  ctx.stroke()

  // Equilibrium: the level the price swings around.
  ctx.save()
  ctx.setLineDash([2, 6])
  ctx.strokeStyle = theme.gold
  ctx.globalAlpha = A(0.18 + 0.4 * look.pend)
  ctx.beginPath()
  ctx.moveTo(plotL, pivotY)
  ctx.lineTo(pivotX, pivotY)
  ctx.stroke()
  ctx.restore()

  // Candles, clipped to the plot so the oldest slides out cleanly.
  ctx.save()
  ctx.beginPath()
  ctx.rect(plotL, top - 10, plotR - plotL + step, priceH + 20)
  ctx.clip()
  const bodyW = Math.max(2, step * 0.56)
  list.forEach((c, j) => {
    const x = xOf(j)
    const up = c.close >= c.open
    ctx.globalAlpha = A(j === list.length - 1 ? 0.95 : theme.light ? 0.75 : 0.6)
    ctx.strokeStyle = ctx.fillStyle = up ? theme.green : theme.red
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(Math.round(x) + 0.5, yP(c.high))
    ctx.lineTo(Math.round(x) + 0.5, yP(c.low))
    ctx.stroke()
    const y1 = yP(Math.max(c.open, c.close))
    ctx.fillRect(x - bodyW / 2, y1, bodyW, Math.max(1.5, yP(Math.min(c.open, c.close)) - y1))
  })
  ctx.restore()

  // The pendulum: its bob is the last price.
  const bob = pendulum(ctx, {
    px: pivotX,
    py: pivotY,
    len: L,
    value: yP(forming.close),
    color: theme.goldLight,
    glow: narrow ? 6 : 7.5,
    guide: look.pend,
    theme,
    A,
  })

  // The price line: the trace the bob leaves behind.
  const grad = ctx.createLinearGradient(plotL, 0, bob.bx, 0)
  grad.addColorStop(0, rgba(theme.gold, 0))
  grad.addColorStop(0.35, rgba(theme.gold, 0.55))
  grad.addColorStop(1, rgba(theme.goldLight, 1))
  ctx.save()
  ctx.beginPath()
  ctx.rect(plotL, 0, W, H)
  ctx.clip()
  ctx.globalAlpha = A(1)
  ctx.strokeStyle = grad
  ctx.lineWidth = 2
  ctx.beginPath()
  list.slice(0, -1).forEach((c, j) => (j ? ctx.lineTo(xOf(j), yP(c.close)) : ctx.moveTo(xOf(j), yP(c.close))))
  ctx.lineTo(bob.bx, bob.by)
  ctx.stroke()
  ctx.restore()

  // ── RSI pane ──
  const zone = 0.05 + 0.13 * look.rsi
  ctx.globalAlpha = A(1)
  ctx.fillStyle = rgba(theme.red, zone)
  ctx.fillRect(plotL, yR(100), plotR - plotL, yR(70) - yR(100))
  ctx.fillStyle = rgba(theme.green, zone)
  ctx.fillRect(plotL, yR(30), plotR - plotL, yR(0) - yR(30))

  ctx.save()
  ctx.setLineDash([3, 5])
  ctx.lineWidth = 1
  for (const [lvl, color, a] of [[70, theme.red, 0.45], [50, theme.muted, 0.25], [30, theme.green, 0.45]]) {
    ctx.strokeStyle = color
    ctx.globalAlpha = A(a + 0.3 * look.rsi)
    ctx.beginPath()
    ctx.moveTo(plotL, yR(lvl))
    ctx.lineTo(plotR, yR(lvl))
    ctx.stroke()
  }
  ctx.restore()

  // Labels: Latin digits in monospace; Persian in the site's font, right to left.
  ctx.globalAlpha = A(0.75)
  ctx.fillStyle = theme.muted
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  ctx.textBaseline = 'bottom'
  ctx.textAlign = 'left'
  ctx.fillText(`RSI ${RSI_LEN}`, plotL + 4, rsiTop - 6)
  ctx.fillText('70', plotL + 4, yR(70) - 3)
  ctx.textBaseline = 'top'
  ctx.fillText('30', plotL + 4, yR(30) + 3)

  ctx.save()
  ctx.direction = 'rtl'
  ctx.font = `800 ${narrow ? 12 : 14}px ${theme.font}`
  ctx.textAlign = 'right'
  ctx.globalAlpha = A(0.3 + 0.7 * look.rsi)
  ctx.fillStyle = theme.red
  ctx.textBaseline = 'bottom'
  ctx.fillText('طمع · اشباع خرید', plotR - 8, yR(70) - 3)
  ctx.fillStyle = theme.green
  ctx.textBaseline = 'top'
  ctx.fillText('ترس · اشباع فروش', plotR - 8, yR(30) + 3)
  ctx.restore()

  // The RSI line.
  ctx.save()
  ctx.beginPath()
  ctx.rect(plotL, rsiTop - 4, W, rsiH + 8)
  ctx.clip()
  ctx.globalAlpha = A(0.95)
  ctx.strokeStyle = theme.light ? theme.text : theme.muted
  ctx.lineWidth = 1.6
  ctx.beginPath()
  list.forEach((c, j) => (j ? ctx.lineTo(xOf(j), yR(c.rsi)) : ctx.moveTo(xOf(j), yR(c.rsi))))
  ctx.stroke()
  ctx.restore()

  // The RSI pendulum: the market's mood between fear and greed.
  const Lr = rsiH * 0.55
  const rsi = forming.rsi
  const mood = rsi >= 70 ? theme.red : rsi <= 30 ? theme.green : theme.gold
  const rb = pendulum(ctx, {
    px: plotR + Lr,
    py: yR(50),
    len: Lr,
    value: yR(rsi),
    color: mood,
    glow: narrow ? 4.5 : 5.5,
    guide: look.rsi,
    theme,
    A,
  })
  // Join the RSI line's end to its bob.
  ctx.globalAlpha = A(0.6)
  ctx.strokeStyle = theme.light ? theme.text : theme.muted
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(xOf(list.length - 1), yR(rsi))
  ctx.lineTo(rb.bx, rb.by)
  ctx.stroke()
  ctx.globalAlpha = 1
}

// ─── Component ──────────────────────────────────────────────────────────────

export default function PendulumChart({ chapters = [] }) {
  const canvasRef = useRef(null)
  const chaptersRef = useRef(chapters)
  chaptersRef.current = chapters

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const market = createMarket()
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let theme = readTheme()
    let W = 0
    let H = 0
    let dpr = 1
    let t = reduced ? 0.6 : 0
    let last = performance.now()
    let raf = 0
    let inView = true
    const look = { ...lookOf(chaptersRef.current[0]), lo: null, hi: null, ease: 1 }

    function frame(now) {
      raf = 0
      // A rAF timestamp is the frame's start, which can be just before the restart that
      // set `last`: never let time run backwards.
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
      last = now
      if (!reduced) {
        t += dt / BAR_SEC
        while (t >= 1) {
          t -= 1
          market.advance()
        }
      }
      const target = targetLook(chaptersRef.current, H)
      const k = reduced ? 1 : 1 - Math.exp(-6 * dt)
      for (const key of ['x', 'w', 'pend', 'rsi', 'dim']) look[key] += (target[key] - look[key]) * k
      look.ease = reduced ? 1 : 1 - Math.exp(-4 * dt)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      draw(ctx, W, H, market, t, look, theme)
      if (!reduced && inView && !document.hidden) raf = requestAnimationFrame(frame)
    }
    const kick = () => {
      if (!raf) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }

    function resize() {
      const r = canvas.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = r.width
      H = r.height
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      kick()
    }
    resize()

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    // Reduced motion: one still frame, redrawn only as the page scrolls.
    const onScroll = () => reduced && kick()
    addEventListener('scroll', onScroll, { passive: true })
    const onVisible = () => !document.hidden && inView && kick()
    document.addEventListener('visibilitychange', onVisible)
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting
      if (inView) kick()
    })
    io.observe(canvas)
    const mo = new MutationObserver(() => {
      theme = readTheme()
      kick()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      mo.disconnect()
      removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return <canvas ref={canvasRef} className="block h-full w-full" />
}
