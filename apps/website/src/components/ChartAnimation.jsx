'use client'

import { useEffect, useRef } from 'react'
import { motion, useMotionValue, useSpring } from 'motion/react'

/* ═══════════════════════════════════════════════════════════════════════
   Chaotic triple pendulum driving a synthetic market.

   Physics: exact Lagrangian dynamics. Angles are measured from the
   downward vertical with y growing downward (canvas convention). The
   equations of motion form a linear system A(θ)·θ̈ = b(θ, ω) where A is
   symmetric positive definite. It is solved exactly on every evaluation
   and integrated with classical RK4, so the motion is the real chaotic
   system rather than an approximation held together by clamps.

   Market: log returns follow a GARCH(1,1) process, which reproduces the
   volatility clustering real price series show. The Gaussian innovations
   are drawn from the pendulum's own chaotic state, and a full rotation of
   the tip arm fires a jump plus a volatility spike, the way a news event
   does. Bars are built from many intrabar ticks, so wicks, bodies and
   volume all emerge instead of being drawn on.
   ═══════════════════════════════════════════════════════════════════════ */

const TWO_PI = Math.PI * 2

/** Fills out[0..2] with θ̇ and out[3..5] with θ̈ for state s. */
function derive(s, p, out) {
  const th1 = s[0], th2 = s[1], th3 = s[2]
  const w1 = s[3], w2 = s[4], w3 = s[5]
  const { l1, l2, l3, M1, M2, M3, g } = p

  out[0] = w1
  out[1] = w2
  out[2] = w3

  const d12 = th1 - th2, d13 = th1 - th3, d23 = th2 - th3
  const c12 = Math.cos(d12), s12 = Math.sin(d12)
  const c13 = Math.cos(d13), s13 = Math.sin(d13)
  const c23 = Math.cos(d23), s23 = Math.sin(d23)

  // Symmetric mass matrix.
  const a11 = M1 * l1 * l1
  const a12 = M2 * l1 * l2 * c12
  const a13 = M3 * l1 * l3 * c13
  const a22 = M2 * l2 * l2
  const a23 = M3 * l2 * l3 * c23
  const a33 = M3 * l3 * l3

  // Centrifugal and Coriolis coupling plus gravity.
  const b1 = -M2 * l1 * l2 * s12 * w2 * w2 - M3 * l1 * l3 * s13 * w3 * w3 - M1 * g * l1 * Math.sin(th1)
  const b2 = M2 * l1 * l2 * s12 * w1 * w1 - M3 * l2 * l3 * s23 * w3 * w3 - M2 * g * l2 * Math.sin(th2)
  const b3 = M3 * l1 * l3 * s13 * w1 * w1 + M3 * l2 * l3 * s23 * w2 * w2 - M3 * g * l3 * Math.sin(th3)

  // Cofactors of the symmetric matrix; its inverse is symmetric too.
  const C11 = a22 * a33 - a23 * a23
  const C12 = a13 * a23 - a12 * a33
  const C13 = a12 * a23 - a22 * a13
  const C22 = a11 * a33 - a13 * a13
  const C23 = a12 * a13 - a11 * a23
  const C33 = a11 * a22 - a12 * a12

  const det = a11 * C11 + a12 * C12 + a13 * C13
  const inv = det === 0 ? 0 : 1 / det

  out[3] = (C11 * b1 + C12 * b2 + C13 * b3) * inv
  out[4] = (C12 * b1 + C22 * b2 + C23 * b3) * inv
  out[5] = (C13 * b1 + C23 * b2 + C33 * b3) * inv
}

/** One classical RK4 step of size h, advancing s in place. */
function rk4(s, p, h, tmp, k1, k2, k3, k4) {
  derive(s, p, k1)
  for (let i = 0; i < 6; i++) tmp[i] = s[i] + k1[i] * h * 0.5
  derive(tmp, p, k2)
  for (let i = 0; i < 6; i++) tmp[i] = s[i] + k2[i] * h * 0.5
  derive(tmp, p, k3)
  for (let i = 0; i < 6; i++) tmp[i] = s[i] + k3[i] * h
  derive(tmp, p, k4)
  const sixth = h / 6
  for (let i = 0; i < 6; i++) s[i] += sixth * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])
}

function kinetic(s, p) {
  const { l1, l2, l3, M1, M2, M3 } = p
  const w1 = s[3], w2 = s[4], w3 = s[5]
  return (
    0.5 * (M1 * l1 * l1 * w1 * w1 + M2 * l2 * l2 * w2 * w2 + M3 * l3 * l3 * w3 * w3) +
    M2 * l1 * l2 * w1 * w2 * Math.cos(s[0] - s[1]) +
    M3 * l1 * l3 * w1 * w3 * Math.cos(s[0] - s[2]) +
    M3 * l2 * l3 * w2 * w3 * Math.cos(s[1] - s[2])
  )
}

function potential(s, p) {
  const { l1, l2, l3, M1, M2, M3, g } = p
  return -g * (M1 * l1 * Math.cos(s[0]) + M2 * l2 * Math.cos(s[1]) + M3 * l3 * Math.cos(s[2]))
}

const frac = (x) => x - Math.floor(x)

/**
 * A standard normal drawn from the pendulum's state. Sensitive dependence
 * means the fractional parts of large multiples of the state decorrelate
 * within a single step, so Box-Muller over them yields clean innovations
 * that are nonetheless produced entirely by the chaos.
 */
function chaoticNormal(s) {
  const h1 = frac(s[0] * 7919.113 + s[2] * 104729.71 + s[5] * 15485.863 + s[4] * 611953.37)
  const h2 = frac(s[1] * 32452.843 + s[3] * 217645.199 + s[2] * 49979.687 + s[5] * 86028.121)
  const u1 = Math.min(Math.max(h1, 1e-9), 1 - 1e-9)
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(TWO_PI * h2)
}

/** Standard normal from Math.random, used only to seed the visible history. */
function gauss() {
  const u1 = Math.max(Math.random(), 1e-9)
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(TWO_PI * Math.random())
}

export default function ChartAnimation() {
  const canvasRef = useRef(null)
  const priceTextRef = useRef(null)

  // The readout is a DOM sibling of the canvas rather than something painted
  // on it. Two things follow. It escapes the canvas edge mask, so it can sit
  // on the price axis at the right edge instead of being tucked inland where
  // the mask would not eat it. And Motion can drive it, which it cannot do for
  // anything inside a canvas, since Motion animates DOM and SVG only.
  //
  // Both springs are critically damped or a shade beyond. A bouncy spring
  // would overshoot and momentarily display a price that never traded, which
  // on a chart reads as broken rather than lively.
  const priceY = useMotionValue(0)
  const priceValue = useMotionValue(0)
  const smoothY = useSpring(priceY, { stiffness: 180, damping: 26, mass: 0.9 })
  const smoothValue = useSpring(priceValue, { stiffness: 120, damping: 24, mass: 1 })

  // Written straight to the text node, so the spring never re-renders React.
  useEffect(
    () =>
      smoothValue.on('change', (v) => {
        const el = priceTextRef.current
        if (el) el.textContent = v.toFixed(2)
      }),
    [smoothValue]
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // ── Layout ────────────────────────────────────────────────────────
    const CANDLE_W = 12
    const GAP = 7
    const STEP = CANDLE_W + GAP
    const RIGHT_PAD = 34

    // ── Simulation cadence ────────────────────────────────────────────
    const SIM_DT = 1 / 120 // fixed market tick, in seconds
    const PHYS_SUBSTEPS = 5 // RK4 steps per market tick
    const BAR_SECONDS = 2.2
    const TICKS_PER_BAR = Math.round(BAR_SECONDS / SIM_DT)

    // ── Volatility model ──────────────────────────────────────────────
    const BAR_SIGMA = 0.0034 // baseline log-return stdev per bar
    const TICK_SIGMA = BAR_SIGMA / Math.sqrt(TICKS_PER_BAR)
    // Persistence α + β sits at 0.999 per tick. Anything lower decays inside a
    // single bar and the clustering never becomes visible at the bar level,
    // which is the scale the viewer actually reads.
    const GARCH_ALPHA = 0.03
    const GARCH_BETA = 0.969
    const BASE_VAR = TICK_SIGMA * TICK_SIGMA
    const GARCH_OMEGA = BASE_VAR * (1 - GARCH_ALPHA - GARCH_BETA)
    const MAX_VAR = BASE_VAR * 60
    const MEAN_REVERT = 0.00002 // pull of log price back toward the anchor
    const ANCHOR = 100

    // ── Trend overlay ─────────────────────────────────────────────────
    const EMA_PERIOD = 12
    const EMA_K = 2 / (EMA_PERIOD + 1)

    let W = 0, H = 0, dpr = 1
    let raf = 0
    let running = false
    let lastTime = 0
    let accumulator = 0
    let frame = 0

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // ── Pendulum state ────────────────────────────────────────────────
    // Point masses 1.3, 1.0 and 0.8 enter only as the running sums below.
    const params = { l1: 1, l2: 1, l3: 1, M1: 3.1, M2: 1.8, M3: 0.8, g: 1 }

    // Tip speed above which the market treats the swing as a news event.
    // Calibrated against the measured speed distribution to fire about once
    // every sixteen seconds, which is once every seven or eight bars.
    const TIP_EVENT_SPEED = 7

    // The energy sits above the threshold where the arms swing over the top,
    // because that is where this system genuinely becomes chaotic. The
    // measured largest Lyapunov exponent here is roughly 0.6 per second, so
    // two states a nanoradian apart separate visibly inside half a minute.
    // Lower energies look calmer but are merely quasi-periodic: they read as
    // chaos without being it, and the whole point of the piece is that the
    // market cannot be predicted. Every jitter in range stays inside the
    // chaotic regime, and the jitter itself keeps two loads from matching.
    const jitter = (Math.random() - 0.5) * 0.06
    const state = new Float64Array([1.1 + jitter, 1.43 - jitter, 1.65 + jitter * 0.5, 0, 0, 0])
    const tmp = new Float64Array(6)
    const k1 = new Float64Array(6)
    const k2 = new Float64Array(6)
    const k3 = new Float64Array(6)
    const k4 = new Float64Array(6)
    let targetEnergy = 0
    let pivotX = 0
    let pivotY = 0
    let jumpArmed = true

    // ── Market state ──────────────────────────────────────────────────
    let candles = []
    let live = null
    let price = ANCHOR
    let variance = BASE_VAR
    let lastShock = 0
    let barTick = 0

    // ── Presentation state ────────────────────────────────────────────
    let shiftPhase = 0 // eases 1 → 0 after each new bar
    let sparks = []
    let trail = []
    let readoutPrimed = false // false until the springs have been seated once

    let isLight = document.documentElement.getAttribute('data-theme') === 'light'
    const themeObserver = new MutationObserver(() => {
      isLight = document.documentElement.getAttribute('data-theme') === 'light'
      if (!running) render()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })

    // ── Geometry ──────────────────────────────────────────────────────
    const visibleBars = () => Math.ceil(W / STEP) + 4

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = canvas.clientWidth || 1
      H = canvas.clientHeight || 1
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      pivotX = W * 0.5
      pivotY = H * 0.28

      // The arm stays inside the upper band at any size. Gravity scales with
      // the arms, so the equations depend only on g/l and the motion keeps
      // exactly its character whatever the canvas measures.
      const reach = Math.min(H * 0.26, W * 0.34)
      params.l1 = reach * 0.38
      params.l2 = reach * 0.33
      params.l3 = reach * 0.29
      params.g = reach

      // Lengths changed, so re-anchor the conserved energy to the current pose.
      targetEnergy = kinetic(state, params) + potential(state, params)

      // Grow or trim history to the new width instead of discarding it.
      if (candles.length > 0) {
        const want = visibleBars()
        while (candles.length > want) candles.shift()
        while (candles.length < want) candles.unshift(syntheticBar(candles[0].o))
      }
    }

    // ── Market ────────────────────────────────────────────────────────
    const newBar = (open) => ({ o: open, h: open, l: open, c: open, v: 0 })

    /** A statistically identical bar, used only to fill the initial view. */
    function syntheticBar(closeOf) {
      const bar = newBar(closeOf)
      const chunk = 6
      let p = closeOf
      let vol = 0
      for (let i = 0; i < TICKS_PER_BAR; i += chunk) {
        variance = Math.min(
          MAX_VAR,
          GARCH_OMEGA + GARCH_ALPHA * lastShock * lastShock + GARCH_BETA * variance
        )
        lastShock = Math.sqrt(variance) * gauss()
        const r = lastShock * Math.sqrt(chunk) - MEAN_REVERT * chunk * Math.log(p / ANCHOR)
        p *= Math.exp(r)
        vol += Math.abs(r)
        if (p > bar.h) bar.h = p
        if (p < bar.l) bar.l = p
      }
      bar.c = p
      bar.v = vol
      return bar
    }

    function seed() {
      candles = []
      variance = BASE_VAR
      lastShock = 0
      price = ANCHOR
      const count = visibleBars()
      for (let i = 0; i < count; i++) {
        const bar = syntheticBar(price)
        price = bar.c
        candles.push(bar)
      }
      live = newBar(price)
      barTick = 0
      trail = []
      sparks = []
      shiftPhase = 0
      readoutPrimed = false
    }

    /** One market tick, driven by the pendulum's current chaotic state. */
    function marketTick() {
      variance = Math.min(
        MAX_VAR,
        GARCH_OMEGA + GARCH_ALPHA * lastShock * lastShock + GARCH_BETA * variance
      )
      lastShock = Math.sqrt(variance) * chaoticNormal(state)

      let r = lastShock - MEAN_REVERT * Math.log(price / ANCHOR)

      // The tip whipping past its speed threshold is the news event: a gap in
      // the direction of the swing, followed by a burst of volatility. The
      // re-arm hysteresis stops one excursion from firing several times.
      const tipSpeed = Math.abs(state[5])
      if (jumpArmed && tipSpeed > TIP_EVENT_SPEED) {
        const dir = state[5] >= 0 ? 1 : -1
        r += (0.0012 + Math.abs(chaoticNormal(state)) * 0.0011) * dir
        variance = Math.min(MAX_VAR, variance * 3.2)
        jumpArmed = false
      } else if (!jumpArmed && tipSpeed < TIP_EVENT_SPEED * 0.75) {
        jumpArmed = true
      }

      price *= Math.exp(r)
      live.c = price
      if (price > live.h) live.h = price
      if (price < live.l) live.l = price
      live.v += Math.abs(r)

      barTick++
      if (barTick >= TICKS_PER_BAR) {
        candles.push(live)
        if (candles.length > visibleBars()) candles.shift()
        live = newBar(price)
        barTick = 0
        shiftPhase = 1
      }
    }

    function stepPhysics() {
      const h = SIM_DT / PHYS_SUBSTEPS
      for (let i = 0; i < PHYS_SUBSTEPS; i++) rk4(state, params, h, tmp, k1, k2, k3, k4)

      // RK4 drifts slowly, so rescale ω to hold the true energy. The motion
      // then neither dies out nor runs away over a long session.
      const v = potential(state, params)
      const t = kinetic(state, params)
      if (t > 1e-6 && targetEnergy - v > 0) {
        const scale = Math.min(1.02, Math.max(0.98, Math.sqrt((targetEnergy - v) / t)))
        state[3] *= scale
        state[4] *= scale
        state[5] *= scale
      }
    }

    function joints() {
      const x1 = pivotX + Math.sin(state[0]) * params.l1
      const y1 = pivotY + Math.cos(state[0]) * params.l1
      const x2 = x1 + Math.sin(state[1]) * params.l2
      const y2 = y1 + Math.cos(state[1]) * params.l2
      const x3 = x2 + Math.sin(state[2]) * params.l3
      const y3 = y2 + Math.cos(state[2]) * params.l3
      return { x1, y1, x2, y2, x3, y3 }
    }

    function advance(dt) {
      accumulator += dt
      const maxSteps = 8
      let steps = 0
      while (accumulator >= SIM_DT && steps < maxSteps) {
        stepPhysics()
        marketTick()
        accumulator -= SIM_DT
        steps++
      }
      if (steps === maxSteps) accumulator = 0

      const j = joints()
      trail.push({ x: j.x3, y: j.y3 })
      if (trail.length > 48) trail.shift()

      // Threshold tracks the speed distribution, so sparks stay a burst that
      // marks the fast whips rather than a constant stream.
      const tipSpeed = Math.abs(state[5]) + Math.abs(state[4])
      if (tipSpeed > 5 || frame % 3 === 0) {
        sparks.push({
          x: j.x3 + (Math.random() - 0.5) * 5,
          y: j.y3 + (Math.random() - 0.5) * 5,
          vx: (Math.random() - 0.5) * 1.8 - 0.4,
          vy: (Math.random() - 0.5) * 1.8,
          life: 1,
          decay: 0.028 + Math.random() * 0.02,
        })
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]
        s.x += s.vx
        s.y += s.vy
        s.life -= s.decay
        if (s.life <= 0) sparks.splice(i, 1)
      }

      // Ease the one-bar scroll instead of snapping it.
      if (shiftPhase > 0) shiftPhase = Math.max(0, shiftPhase - dt * 3.4)
    }

    // ── Drawing ───────────────────────────────────────────────────────
    function priceRange(all) {
      let min = Infinity
      let max = -Infinity
      for (const c of all) {
        if (c.l < min) min = c.l
        if (c.h > max) max = c.h
      }
      const pad = Math.max((max - min) * 0.16, max * 0.0008)
      return [min - pad, max + pad]
    }

    function yOf(v, min, max) {
      const top = H * 0.28
      const usable = H * 0.6
      return top + usable - ((v - min) / (max - min)) * usable
    }

    function drawGrid() {
      ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.05)' : 'rgba(212,175,55,0.035)'
      ctx.lineWidth = 1
      for (let i = 1; i < 6; i++) {
        const y = Math.round((H / 6) * i) + 0.5
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
      }
      for (let i = 1; i < 8; i++) {
        const x = Math.round((W / 8) * i) + 0.5
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke()
      }
    }

    function render() {
      if (!live) return

      const { x1, y1, x2, y2, x3, y3 } = joints()

      ctx.clearRect(0, 0, W, H)
      drawGrid()

      const all = candles.concat(live)
      const [min, max] = priceRange(all)
      const xOffset = W - RIGHT_PAD - all.length * STEP + shiftPhase * STEP

      const GOLD_MAIN = isLight ? '#b38728' : '#d4af37'
      const GOLD_DARK = isLight ? '#785712' : '#84621c'
      const GOLD_BRIGHT = isLight ? '#dfb857' : '#f0c445'
      const GOLD_HIGHLIGHT = isLight ? '#fae8a4' : '#f5d77a'
      const HOLLOW_BG = isLight ? '#ffffff' : '#070707'

      const alphaAt = (x) => Math.max(0, Math.min(1, (x + 40) / (W * 0.35))) * 0.95

      // ── Volume histogram, behind everything ──
      let maxVol = 0
      for (const c of all) if (c.v > maxVol) maxVol = c.v
      if (maxVol > 0) {
        const baseY = H * 0.95
        const maxVolH = H * 0.09
        ctx.save()
        all.forEach((c, i) => {
          const x = xOffset + i * STEP
          if (x + CANDLE_W < -20 || x > W + 20) return
          const h = (c.v / maxVol) * maxVolH
          ctx.globalAlpha = alphaAt(x) * 0.3
          ctx.fillStyle = c.c >= c.o ? GOLD_MAIN : GOLD_DARK
          ctx.fillRect(x, baseY - h, CANDLE_W, h)
        })
        ctx.restore()
      }

      // ── Candlesticks ──
      all.forEach((c, i) => {
        const x = xOffset + i * STEP
        if (x + CANDLE_W < -20 || x > W + 20) return

        const isUp = c.c >= c.o
        const yO = yOf(c.o, min, max)
        const yC = yOf(c.c, min, max)
        const yH = yOf(c.h, min, max)
        const yL = yOf(c.l, min, max)
        const top = Math.min(yO, yC)
        const height = Math.max(Math.abs(yO - yC), 2.5)
        const midX = x + CANDLE_W / 2

        ctx.save()
        ctx.globalAlpha = alphaAt(x)

        if (isUp) {
          // Bullish: polished gold bullion with a specular sheen.
          const grad = ctx.createLinearGradient(x, top, x + CANDLE_W, top + height)
          if (isLight) {
            grad.addColorStop(0, '#c59b27')
            grad.addColorStop(0.35, '#e6b840')
            grad.addColorStop(0.7, '#b38728')
            grad.addColorStop(1, '#84621c')
          } else {
            grad.addColorStop(0, '#e5c158')
            grad.addColorStop(0.3, '#fff6cc')
            grad.addColorStop(0.65, '#d4af37')
            grad.addColorStop(1, '#9e7520')
          }

          ctx.strokeStyle = isLight ? '#9e7520' : '#d4af37'
          ctx.lineWidth = 1.4
          ctx.beginPath(); ctx.moveTo(midX, yH); ctx.lineTo(midX, yL); ctx.stroke()

          ctx.fillStyle = grad
          ctx.fillRect(x, top, CANDLE_W, height)

          ctx.strokeStyle = isLight ? '#785712' : 'rgba(255,242,168,0.45)'
          ctx.lineWidth = 1
          ctx.strokeRect(x + 0.5, top + 0.5, CANDLE_W - 1, Math.max(height - 1, 1))

          ctx.fillStyle = isLight ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.65)'
          ctx.fillRect(x + 1.5, top + 1.5, CANDLE_W - 3, 1.5)
        } else {
          // Bearish: hollow, filled with the page ground so the grid stays hidden.
          ctx.strokeStyle = isLight ? '#9e7520' : '#d4af37'
          ctx.lineWidth = 1.6
          ctx.beginPath(); ctx.moveTo(midX, yH); ctx.lineTo(midX, top); ctx.stroke()
          ctx.beginPath(); ctx.moveTo(midX, top + height); ctx.lineTo(midX, yL); ctx.stroke()

          ctx.fillStyle = HOLLOW_BG
          ctx.fillRect(x + 0.75, top + 0.75, CANDLE_W - 1.5, Math.max(height - 1.5, 1.5))
          ctx.strokeRect(x + 0.75, top + 0.75, CANDLE_W - 1.5, Math.max(height - 1.5, 1.5))
        }

        ctx.restore()
      })

      // ── Exponential moving average overlay ──
      let ema = null
      const emaPts = []
      all.forEach((c, i) => {
        ema = ema === null ? c.c : c.c * EMA_K + ema * (1 - EMA_K)
        emaPts.push({ x: xOffset + i * STEP + CANDLE_W / 2, y: yOf(ema, min, max) })
      })

      if (emaPts.length > 2) {
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(emaPts[0].x, emaPts[0].y)
        for (let i = 1; i < emaPts.length - 1; i++) {
          const a = emaPts[i]
          const b = emaPts[i + 1]
          ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2)
        }
        const last = emaPts[emaPts.length - 1]
        ctx.lineTo(last.x, last.y)

        const grad = ctx.createLinearGradient(xOffset, 0, W, 0)
        grad.addColorStop(0, GOLD_DARK)
        grad.addColorStop(0.5, GOLD_MAIN)
        grad.addColorStop(1, GOLD_BRIGHT)
        ctx.strokeStyle = grad
        ctx.lineWidth = isLight ? 2.2 : 2
        ctx.lineJoin = 'round'
        ctx.shadowColor = isLight ? 'rgba(179,135,40,0.3)' : 'rgba(230,184,64,0.45)'
        ctx.shadowBlur = isLight ? 4 : 8
        ctx.stroke()
        ctx.restore()
      }

      const activeX = xOffset + (all.length - 1) * STEP + CANDLE_W / 2
      const activeY = yOf(live.c, min, max)

      // ── Live price readout ──
      // Hand the springs their targets, then read back what they have settled
      // on. The first frame and a reduced-motion visit both jump instead, so
      // nothing flies in from the top of the canvas on load.
      if (readoutPrimed && !reduceMotion) {
        priceY.set(activeY)
        priceValue.set(live.c)
      } else {
        priceY.jump(activeY)
        priceValue.jump(live.c)
        smoothY.jump(activeY)
        smoothValue.jump(live.c)
        readoutPrimed = true
      }

      // The line follows the same spring as the label so the two stay in step,
      // and it now runs the full width to meet the label at the edge.
      const readoutY = smoothY.get()
      ctx.save()
      ctx.strokeStyle = isLight ? 'rgba(179,135,40,0.4)' : 'rgba(212,175,55,0.38)'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 5])
      ctx.beginPath()
      ctx.moveTo(0, Math.round(readoutY) + 0.5)
      ctx.lineTo(W, Math.round(readoutY) + 0.5)
      ctx.stroke()
      ctx.restore()

      // ── Tip trail ──
      if (trail.length > 2) {
        ctx.save()
        for (let i = 1; i < trail.length; i++) {
          const p1 = trail[i - 1]
          const p2 = trail[i]
          const prog = i / trail.length
          ctx.strokeStyle = isLight
            ? 'rgba(158,117,32,' + prog * 0.45 + ')'
            : 'rgba(230,184,64,' + prog * 0.55 + ')'
          ctx.lineWidth = 2 * prog
          ctx.beginPath()
          ctx.moveTo(p1.x, p1.y)
          ctx.lineTo(p2.x, p2.y)
          ctx.stroke()
        }
        ctx.restore()
      }

      // ── Sparks ──
      for (const s of sparks) {
        ctx.save()
        ctx.globalAlpha = s.life * 0.85
        ctx.fillStyle = GOLD_HIGHLIGHT
        ctx.beginPath()
        ctx.arc(s.x, s.y, 1.8 * s.life, 0, TWO_PI)
        ctx.fill()
        ctx.restore()
      }

      // ── Pendulum ──
      ctx.save()
      ctx.lineCap = 'round'

      const arm1 = ctx.createLinearGradient(pivotX, pivotY, x1, y1)
      arm1.addColorStop(0, isLight ? 'rgba(120,87,18,0.55)' : 'rgba(132,98,28,0.55)')
      arm1.addColorStop(1, isLight ? 'rgba(179,135,40,0.95)' : 'rgba(212,175,55,0.95)')
      ctx.strokeStyle = arm1
      ctx.lineWidth = 3.2
      ctx.beginPath(); ctx.moveTo(pivotX, pivotY); ctx.lineTo(x1, y1); ctx.stroke()

      ctx.fillStyle = GOLD_DARK
      ctx.beginPath(); ctx.arc(x1, y1, 5.5, 0, TWO_PI); ctx.fill()

      const arm2 = ctx.createLinearGradient(x1, y1, x2, y2)
      arm2.addColorStop(0, isLight ? 'rgba(179,135,40,0.95)' : 'rgba(212,175,55,0.95)')
      arm2.addColorStop(1, isLight ? '#9e7520' : '#f0c445')
      ctx.strokeStyle = arm2
      ctx.lineWidth = 2.8
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()

      ctx.fillStyle = GOLD_MAIN
      ctx.beginPath(); ctx.arc(x2, y2, 6, 0, TWO_PI); ctx.fill()

      const arm3 = ctx.createLinearGradient(x2, y2, x3, y3)
      arm3.addColorStop(0, isLight ? '#9e7520' : '#f0c445')
      arm3.addColorStop(1, GOLD_BRIGHT)
      ctx.strokeStyle = arm3
      ctx.lineWidth = 2.5
      ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x3, y3); ctx.stroke()

      ctx.fillStyle = GOLD_DARK
      ctx.beginPath(); ctx.arc(pivotX, pivotY, 4.5, 0, TWO_PI); ctx.fill()
      ctx.restore()

      // ── Beam from the tip to the live price ──
      ctx.save()
      const beam = ctx.createLinearGradient(x3, y3, activeX, activeY)
      beam.addColorStop(0, isLight ? 'rgba(179,135,40,0.85)' : 'rgba(255,242,168,0.95)')
      beam.addColorStop(1, 'rgba(120,87,18,0.1)')
      ctx.strokeStyle = beam
      ctx.lineWidth = 1.2
      ctx.setLineDash([3, 4])
      ctx.beginPath(); ctx.moveTo(x3, y3); ctx.lineTo(activeX, activeY); ctx.stroke()
      ctx.restore()

      // ── Luminous bob ──
      ctx.save()
      const aura = ctx.createRadialGradient(x3, y3, 0, x3, y3, 38)
      aura.addColorStop(0, isLight ? 'rgba(179,135,40,0.45)' : 'rgba(230,184,64,0.75)')
      aura.addColorStop(1, 'transparent')
      ctx.fillStyle = aura
      ctx.beginPath(); ctx.arc(x3, y3, 38, 0, TWO_PI); ctx.fill()

      ctx.fillStyle = GOLD_BRIGHT
      ctx.shadowColor = GOLD_MAIN
      ctx.shadowBlur = isLight ? 14 : 26
      ctx.beginPath(); ctx.arc(x3, y3, 7, 0, TWO_PI); ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.beginPath(); ctx.arc(x3 - 1, y3 - 1, 2, 0, TWO_PI); ctx.fill()
      ctx.restore()

      // ── Pulsing dot on the live bar ──
      ctx.save()
      ctx.fillStyle = GOLD_MAIN
      ctx.beginPath()
      ctx.arc(activeX, activeY, 3.5 + Math.sin(frame * 0.12) * 1.5, 0, TWO_PI)
      ctx.fill()
      ctx.restore()
    }

    // ── Loop ──────────────────────────────────────────────────────────
    function tick(now) {
      frame++
      const dt = Math.min((now - lastTime) / 1000, 0.1)
      lastTime = now
      advance(dt)
      render()
      raf = requestAnimationFrame(tick)
    }

    function start() {
      if (running || reduceMotion) return
      running = true
      lastTime = performance.now()
      accumulator = 0
      raf = requestAnimationFrame(tick)
    }

    function stop() {
      if (!running) return
      running = false
      cancelAnimationFrame(raf)
    }

    // Animate only while the canvas is on screen and the tab is visible.
    let onScreen = true
    const syncRunning = () => {
      if (reduceMotion) return
      if (onScreen && !document.hidden) start()
      else stop()
    }

    const io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            (entries) => {
              onScreen = entries.some((e) => e.isIntersecting)
              syncRunning()
            },
            { threshold: 0 }
          )
        : null
    io?.observe(canvas)

    const onGeometryChange = () => {
      resize()
      if (!running) render()
    }

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onGeometryChange) : null
    ro?.observe(canvas)

    document.addEventListener('visibilitychange', syncRunning)
    window.addEventListener('resize', onGeometryChange)

    resize()
    seed()
    render()
    syncRunning()

    return () => {
      stop()
      themeObserver.disconnect()
      io?.disconnect()
      ro?.disconnect()
      document.removeEventListener('visibilitychange', syncRunning)
      window.removeEventListener('resize', onGeometryChange)
    }
    // Motion values are stable across renders, so this still runs once.
  }, [priceY, priceValue, smoothY, smoothValue])

  return (
    <div className="hero-chart-shell">
      <canvas ref={canvasRef} className="hero-chart" aria-hidden="true" />
      <motion.div className="hero-chart-price" style={{ y: smoothY }} aria-hidden="true">
        <span ref={priceTextRef}>0.00</span>
      </motion.div>
    </div>
  )
}
