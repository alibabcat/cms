'use client'

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { readTheme, targetLook } from './PendulumChart.jsx'

/**
 * The پاندولیسم landing's background: one cloud of glowing particles that takes the
 * shape of each chapter's idea and flows into the next as the page scrolls. The models:
 *
 *   pendulum  a swinging pendulum, the method's emblem
 *   wave      the market's rhythm: a moving wave, crests red, troughs green
 *   candles   rising candlesticks under a gold trend line
 *   brain     the trader's mind, fear (green) and greed (red), sparks between them
 *   path      learn, practise, trade: three rising platforms joined by an arrow
 *   coin      a gold coin with a bull arrow on its face
 *
 * Between two models the particles break loose and swirl before they settle. Bloom
 * makes them glow. `chapters`: [{ id, side, model }]; the model is framed in the part of
 * the screen the chapter's card leaves free (`side`, narrower when `wide`). Text is HTML laid over the canvas
 * (WebGL can't shape Persian letters). `onFail` is called if WebGL can't start or its
 * context is lost, so the caller can fall back to the 2D chart.
 */

const MODELS = ['pendulum', 'wave', 'candles', 'brain', 'path', 'coin']
const RADIUS = 2.9 // the framing radius of every model
const TAU = Math.PI * 2
// [x, width] of the screen the model is framed in, as shares of the viewport.
// A chapter marked `wide` has a wider card, which leaves a narrower strip free.
const SIDES = { left: [0.1, 0.4], right: [0.56, 0.4], full: [0.15, 0.7] }
const SIDES_WIDE = { left: [0.08, 0.26], right: [0.665, 0.3], full: [0.15, 0.7] }
// Models framed tighter than RADIUS: the coin grows until its rim frames the sign-up card.
const ZOOM = { coin: 0.6 }

function lookOf(c) {
  const [rx, rw] = (c?.wide ? SIDES_WIDE : SIDES)[c?.side] || SIDES.full
  const m = MODELS.includes(c?.model) ? c.model : 'pendulum'
  const look = { rx, rw, zoom: ZOOM[m] ?? 1, dim: c?.focus === 'dim' ? 1 : 0 }
  for (const name of MODELS) look[name] = name === m ? 1 : 0
  return look
}

// ─── Shapes ─────────────────────────────────────────────────────────────────

/**
 * A model is built from parts, each a share of the particles placed by `at(j, n)`,
 * which returns [x, y, z, colour, tag]. `tag` marks particles that `animate` moves.
 */
function shapeBuilder(count, seed) {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const pos = new Float32Array(count * 3)
  const col = new Float32Array(count * 3)
  const tag = new Uint8Array(count)
  const extra = new Float32Array(count * 4) // per particle data an animation may need
  let i = 0
  return {
    rnd,
    add(share, at) {
      const n = share === 'rest' ? count - i : Math.min(count - i, Math.round(count * share))
      for (let j = 0; j < n; j++, i++) {
        const [x, y, z, c, t = 0, e] = at(j, n, i)
        pos[i * 3] = x
        pos[i * 3 + 1] = y
        pos[i * 3 + 2] = z
        col[i * 3] = c.r
        col[i * 3 + 1] = c.g
        col[i * 3 + 2] = c.b
        tag[i] = t
        if (e) extra.set(e, i * 4)
      }
    },
    done: (animate) => ({ pos, col, tag, extra, animate, live: pos.slice() }),
  }
}

const mix = (a, b, t) => a.clone().lerp(b, t)

function onSphere(rnd, r) {
  const u = rnd() * 2 - 1
  const a = rnd() * TAU
  const k = Math.sqrt(1 - u * u)
  return [r * k * Math.cos(a), r * u, r * k * Math.sin(a)]
}
function jitter(rnd, a) {
  return (rnd() - 0.5) * a
}
/** A point on segment a→b, thickened by `th`. */
function onSeg(rnd, a, b, th = 0.03) {
  const t = rnd()
  return [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t + jitter(rnd, th))
}
/** A point on one of a box's 12 edges. */
function onBoxEdge(rnd, [cx, cy, cz], [w, h, d]) {
  const e = Math.floor(rnd() * 12)
  const t = rnd() - 0.5
  const sx = e & 1 ? 0.5 : -0.5
  const sy = e & 2 ? 0.5 : -0.5
  const axis = Math.floor(e / 4)
  const p = axis === 0 ? [t, sx, sy] : axis === 1 ? [sx, t, sy] : [sx, sy, t]
  return [cx + p[0] * w + jitter(rnd, 0.015), cy + p[1] * h + jitter(rnd, 0.015), cz + p[2] * d + jitter(rnd, 0.015)]
}
/** A point on a box's faces. */
function onBoxFace(rnd, [cx, cy, cz], [w, h, d]) {
  const areas = [h * d, h * d, w * d, w * d, w * h, w * h]
  let r = rnd() * areas.reduce((a, b) => a + b)
  let f = 0
  while (r > areas[f]) r -= areas[f++]
  const u = rnd() - 0.5
  const v = rnd() - 0.5
  const side = f % 2 ? 0.5 : -0.5
  const p = f < 2 ? [side, u, v] : f < 4 ? [u, side, v] : [u, v, side]
  return [cx + p[0] * w, cy + p[1] * h, cz + p[2] * d]
}

function buildShapes(count, P) {
  const shapes = {}

  // ── Pendulum: pivot ring, rod, a glowing bob and the arc it sweeps. ──
  {
    const b = shapeBuilder(count, 11)
    const { rnd } = b
    const PIV = [0, 2.2, 0]
    const ROD = 3.0
    b.add(0.05, () => {
      const a = rnd() * TAU
      return [PIV[0] + Math.cos(a) * 0.2 + jitter(rnd, 0.03), PIV[1] + Math.sin(a) * 0.2, jitter(rnd, 0.06), P.goldL, 1]
    })
    b.add(0.13, () => [...onSeg(rnd, PIV, [0, PIV[1] - ROD + 0.5, 0], 0.035), mix(P.gold, P.goldL, rnd()), 1])
    b.add(0.4, () => {
      const p = onSphere(rnd, 0.52 + jitter(rnd, 0.02))
      const lit = Math.max(0, (p[0] + p[1] + p[2] * 1.4) / 1.2)
      return [p[0], PIV[1] - ROD + p[1], p[2], mix(P.gold, P.hot, Math.min(1, lit)), 1]
    })
    b.add(0.08, () => {
      const p = onSphere(rnd, 0.3 * Math.cbrt(rnd()))
      return [p[0], PIV[1] - ROD + p[1], p[2], P.hot, 1]
    })
    b.add(0.12, () => {
      const p = onSphere(rnd, 0.6 + rnd() * 0.9)
      return [p[0], PIV[1] - ROD + p[1], p[2], mix(P.gold, P.dark, rnd() * 0.6), 1]
    })
    // The arc, still while the pendulum swings along it.
    b.add('rest', () => {
      const a = -Math.PI / 2 + (rnd() - 0.5) * 1.5
      const r = ROD + jitter(rnd, 0.06)
      return [PIV[0] + Math.cos(a) * r, PIV[1] + Math.sin(a) * r, jitter(rnd, 0.1), mix(P.gold, P.dark, 0.35 + 0.4 * rnd()), 0]
    })
    shapes.pendulum = b.done((t, s) => {
      const th = 0.5 * Math.sin(t * 1.5)
      const c = Math.cos(th)
      const sn = Math.sin(th)
      for (let i = 0; i < count; i++) {
        if (!s.tag[i]) continue
        const x = s.pos[i * 3] - PIV[0]
        const y = s.pos[i * 3 + 1] - PIV[1]
        s.live[i * 3] = PIV[0] + x * c - y * sn
        s.live[i * 3 + 1] = PIV[1] + x * sn + y * c
      }
    })
  }

  // ── Wave: the market's rhythm, a moving surface around a gold equilibrium. ──
  {
    const b = shapeBuilder(count, 23)
    const { rnd } = b
    b.add(0.84, () => [(rnd() - 0.5) * 5.8, 0, (rnd() - 0.5) * 2.4, P.gold, 1])
    b.add(0.08, () => [(rnd() - 0.5) * 5.8, jitter(rnd, 0.02), jitter(rnd, 0.04), mix(P.gold, P.dark, 0.3), 0])
    b.add('rest', () => {
      const p = onSphere(rnd, 0.16 * Math.cbrt(rnd()))
      return [p[0], p[1], p[2], P.hot, 2, p]
    })
    const height = (x, z, t) => 0.8 * Math.sin(1.35 * x - 2 * t) * (0.65 + 0.35 * Math.cos(1.2 * z + 0.7 * t))
    const lerpInto = (s, k, a, c, f) => {
      s.col[k] = a.r + (c.r - a.r) * f
      s.col[k + 1] = a.g + (c.g - a.g) * f
      s.col[k + 2] = a.b + (c.b - a.b) * f
    }
    shapes.wave = b.done((t, s) => {
      for (let i = 0; i < count; i++) {
        const k = i * 3
        if (s.tag[i] === 1) {
          const y = height(s.pos[k], s.pos[k + 2], t)
          s.live[k + 1] = y
          const v = y / 0.8
          lerpInto(s, k, P.gold, v > 0 ? P.red : P.green, Math.min(1, Math.abs(v) * 1.2))
        } else if (s.tag[i] === 2) {
          // A bright bead riding the wave where x = 0, like the pendulum's bob.
          s.live[k + 1] = height(0, 0, t) + s.extra[i * 4 + 1]
        }
      }
    })
  }

  // ── Candles: an uptrend of glowing candlesticks under a trend line. ──
  {
    const b = shapeBuilder(count, 37)
    const { rnd } = b
    // [open, close, high, low]
    const C = [
      [-1.6, -0.9, -0.7, -1.9],
      [-0.9, -0.2, 0.1, -1.1],
      [-0.2, -0.6, 0.0, -0.9],
      [-0.6, 0.5, 0.8, -0.7],
      [0.5, 0.15, 0.7, -0.1],
      [0.15, 1.5, 1.8, 0.0],
    ]
    const X = (k) => -2.5 + k * 1.0
    const per = 0.84 / C.length
    C.forEach(([o, c, h, l], k) => {
      const color = c >= o ? P.green : P.red
      const ctr = [X(k), (o + c) / 2, 0]
      const size = [0.5, Math.abs(c - o), 0.5]
      b.add(per * 0.5, () => [...onBoxEdge(rnd, ctr, size), mix(color, P.hot, rnd() * 0.35), 1, [k]])
      b.add(per * 0.38, () => [...onBoxFace(rnd, ctr, size), mix(color, P.dark, 0.25 + rnd() * 0.4), 1, [k]])
      b.add(per * 0.12, () => {
        const top = rnd() < (h - Math.max(o, c)) / (h - Math.max(o, c) + Math.min(o, c) - l + 1e-6)
        const p = top ? onSeg(rnd, [X(k), Math.max(o, c), 0], [X(k), h, 0], 0.02) : onSeg(rnd, [X(k), l, 0], [X(k), Math.min(o, c), 0], 0.02)
        return [...p, color, 1, [k]]
      })
    })
    b.add('rest', () => {
      const p = onSeg(rnd, [-2.9, -2.0, 0.35], [2.9, 2.1, 0.35], 0.03)
      return [...p, mix(P.gold, P.hot, rnd() * 0.5), 0]
    })
    shapes.candles = b.done((t, s) => {
      for (let i = 0; i < count; i++) {
        if (!s.tag[i]) continue
        s.live[i * 3 + 1] = s.pos[i * 3 + 1] + 0.07 * Math.sin(t * 1.3 + s.extra[i * 4] * 0.9)
      }
    })
  }

  // ── Brain: two folded hemispheres, fear and greed, with sparks between them. ──
  {
    const b = shapeBuilder(count, 41)
    const { rnd } = b
    const hemi = (side) => () => {
      const u = rnd() * TAU
      const v = Math.acos(rnd() * 2 - 1)
      const fold = 1 + 0.13 * Math.sin(9 * u + 3 * v) * Math.sin(7 * v) + 0.06 * Math.sin(17 * u)
      let x = Math.sin(v) * Math.cos(u)
      const y = Math.cos(v)
      const z = Math.sin(v) * Math.sin(u)
      x = side * (0.2 + Math.abs(x) * 0.9)
      const p = [x * fold, y * 1.15 * fold * (y < 0 ? 0.8 : 1), z * 1.45 * fold]
      const base = side < 0 ? P.green : P.red
      return [...p, mix(mix(base, P.gold, 0.25 * (fold - 0.9) * 5), P.hot, rnd() * 0.25), 1]
    }
    b.add(0.36, hemi(-1))
    b.add(0.36, hemi(1))
    // Sparks crossing between the halves along arcs.
    b.add(0.14, () => {
      const a = onSphere(rnd, 1)
      const c = onSphere(rnd, 1)
      return [0, 0, 0, P.hot, 2, [Math.abs(a[1]) * 0.9 - 0.2, a[2] * 1.2, c[2] * 1.2, rnd()]]
    })
    // A tilted ring around the mind: the RSI from 0 to 100.
    b.add('rest', (j, n) => {
      const a = (j / n) * TAU
      const r = 2.35 + jitter(rnd, 0.04)
      const v = (Math.sin(a) + 1) / 2
      return [Math.cos(a) * r, Math.sin(a) * r * 0.32, Math.sin(a) * r * 0.9, mix(P.green, P.red, v), 3]
    })
    shapes.brain = b.done((t, s) => {
      const pulse = 1 + 0.025 * Math.sin(t * 2.2)
      const spin = t * 0.25
      const cs = Math.cos(spin)
      const sn = Math.sin(spin)
      for (let i = 0; i < count; i++) {
        const k = i * 3
        const tg = s.tag[i]
        if (tg === 1) {
          s.live[k] = s.pos[k] * pulse
          s.live[k + 1] = s.pos[k + 1] * pulse
          s.live[k + 2] = s.pos[k + 2] * pulse
        } else if (tg === 2) {
          const e = i * 4
          const u = (s.extra[e + 3] + t * 0.35) % 1
          const side = s.extra[e + 3] > 0.5 ? 1 : -1
          s.live[k] = side * (1 - 2 * u) * 0.95
          s.live[k + 1] = s.extra[e] + Math.sin(u * Math.PI) * 0.55
          s.live[k + 2] = s.extra[e + 1] * (1 - u) + s.extra[e + 2] * u
        } else if (tg === 3) {
          const x = s.pos[k]
          const z = s.pos[k + 2]
          s.live[k] = x * cs - z * sn
          s.live[k + 2] = x * sn + z * cs
        }
      }
    })
  }

  // ── Path: learn, practise, trade: three rising platforms and the arrow through them. ──
  const STEPS = [
    [-1.8, -1.2, 0],
    [0, 0, 0],
    [1.8, 1.2, 0],
  ]
  const TILT = 0.38 // the platforms lean towards the camera, so they read as rings
  {
    const b = shapeBuilder(count, 53)
    const { rnd } = b
    STEPS.forEach(([x, y, z], k) => {
      const glow = mix(P.gold, P.hot, k * 0.3)
      b.add(0.15, () => {
        const a = rnd() * TAU
        const r = 0.8 + jitter(rnd, 0.05)
        return [x + Math.cos(a) * r, y + Math.sin(a) * r * TILT + jitter(rnd, 0.04), z + Math.sin(a) * r * 0.9, glow, 1, [x, y, z, k]]
      })
      b.add(0.08, () => {
        const a = rnd() * TAU
        const r = 0.78 * Math.sqrt(rnd())
        return [x + Math.cos(a) * r, y - 0.04 + Math.sin(a) * r * TILT, z + Math.sin(a) * r * 0.9, mix(P.gold, P.dark, 0.55), 0]
      })
    })
    // Particles flowing up the arrow, and its head.
    b.add(0.22, () => [0, 0, 0, mix(P.green, P.hot, rnd() * 0.4), 2, [rnd()]])
    b.add('rest', () => {
      const t = rnd()
      const w = (1 - t) * 0.28
      return [2.3 + t * 0.4 + jitter(rnd, 0.02), 1.95 + t * 0.28 + (rnd() - 0.5) * w * 2, 0.2 + jitter(rnd, 0.05), P.green, 0]
    })
    const way = [[-2.5, -1.75], ...STEPS.map(([x, y]) => [x, y + 0.35]), [2.45, 2.1]]
    shapes.path = b.done((t, s) => {
      for (let i = 0; i < count; i++) {
        const k = i * 3
        const tg = s.tag[i]
        if (tg === 1) {
          // Each platform's ring turns slowly.
          const e = i * 4
          const a = t * (0.4 + 0.15 * s.extra[e + 3])
          const dx = s.pos[k] - s.extra[e]
          const dz = (s.pos[k + 2] - s.extra[e + 2]) / 0.9
          const dz2 = dx * Math.sin(a) + dz * Math.cos(a)
          s.live[k] = s.extra[e] + dx * Math.cos(a) - dz * Math.sin(a)
          s.live[k + 1] = s.pos[k + 1] - dz * TILT + dz2 * TILT
          s.live[k + 2] = s.extra[e + 2] + dz2 * 0.9
        } else if (tg === 2) {
          const u = (s.extra[i * 4] + t * 0.12) % 1
          const f = u * (way.length - 1)
          const seg = Math.floor(f)
          const [x0, y0] = way[seg]
          const [x1, y1] = way[seg + 1]
          const r = f - seg
          const wob = Math.sin(i * 12.9898) * 0.04
          s.live[k] = x0 + (x1 - x0) * r + wob
          s.live[k + 1] = y0 + (y1 - y0) * r + wob
          s.live[k + 2] = 0.2 + Math.cos(i * 7.31) * 0.04
        }
      }
    })
    shapes.path.labels = STEPS
  }

  // ── Coin: a gold coin, a bull arrow on its face. ──
  {
    const b = shapeBuilder(count, 67)
    const { rnd } = b
    const R = 1.75
    const T = 0.24
    b.add(0.22, () => {
      const a = rnd() * TAU
      return [Math.cos(a) * R, Math.sin(a) * R, (rnd() - 0.5) * T, mix(P.gold, P.dark, 0.2 + rnd() * 0.3), 1]
    })
    b.add(0.14, () => {
      const a = rnd() * TAU
      const z = rnd() < 0.5 ? -T / 2 : T / 2
      const r = R - 0.12 + jitter(rnd, 0.05)
      return [Math.cos(a) * r, Math.sin(a) * r, z, mix(P.goldL, P.hot, rnd() * 0.5), 1]
    })
    b.add(0.4, () => {
      const a = rnd() * TAU
      const r = (R - 0.2) * Math.sqrt(rnd())
      const z = rnd() < 0.6 ? T / 2 : -T / 2
      return [Math.cos(a) * r, Math.sin(a) * r, z, mix(P.gold, P.dark, 0.35 + 0.35 * (r / R)), 1]
    })
    // The bull arrow, raised off the face.
    const zig = [
      [-1.0, -0.65],
      [-0.35, 0.0],
      [0.05, -0.3],
      [0.85, 0.6],
    ]
    b.add(0.18, () => {
      const seg = Math.floor(rnd() * (zig.length - 1))
      const p = onSeg(rnd, [...zig[seg], T / 2 + 0.05], [...zig[seg + 1], T / 2 + 0.05], 0.07)
      return [...p, mix(P.hot, P.goldL, rnd() * 0.3), 1]
    })
    b.add('rest', () => {
      const t = rnd()
      const w = (1 - t) * 0.3
      return [0.7 + t * 0.35 + jitter(rnd, 0.03), 0.45 + t * 0.35 + (rnd() - 0.5) * w * 2, T / 2 + 0.05, P.hot, 1]
    })
    shapes.coin = b.done((t, s) => {
      const a = 0.55 * Math.sin(t * 0.7)
      const c = Math.cos(a)
      const sn = Math.sin(a)
      const bob = 0.08 * Math.sin(t * 1.1)
      for (let i = 0; i < count; i++) {
        const k = i * 3
        const x = s.pos[k]
        const z = s.pos[k + 2]
        s.live[k] = x * c + z * sn
        s.live[k + 1] = s.pos[k + 1] + bob
        s.live[k + 2] = -x * sn + z * c
      }
    })
  }

  return shapes
}

// ─── Rendering ──────────────────────────────────────────────────────────────

const VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uSize;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vTwinkle = 0.6 + 0.4 * sin(uTime * (1.5 + aPhase * 2.0) + aPhase * 6.2831);
    gl_PointSize = aSize * uSize * (0.75 + 0.25 * vTwinkle) / -mv.z;
    vColor = aColor;
  }
`
const FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.5, 0.0, d);
    float a = core * core;
    gl_FragColor = vec4(vColor * (0.7 + 0.9 * a), a * vTwinkle * uOpacity);
  }
`

function palette(theme) {
  const c = (v) => new THREE.Color(v)
  return {
    gold: c(theme.gold),
    goldL: c(theme.goldLight),
    green: c(theme.green),
    red: c(theme.red),
    hot: theme.light ? c(theme.gold) : c('#fff6dc'),
    dark: theme.light ? c(theme.text) : c(theme.bg),
  }
}

export default function Concept3D({ chapters = [], onFail }) {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const tags = useRef({})
  const chaptersRef = useRef(chapters)
  chaptersRef.current = chapters
  const failRef = useRef(onFail)
  failRef.current = onFail

  useEffect(() => {
    const canvas = canvasRef.current
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    } catch {
      failRef.current?.()
      return
    }
    const small = innerWidth < 768
    const COUNT = small ? 7000 : 13000
    const DUST = small ? 500 : 1100

    const scene = new THREE.Scene()
    scene.background = new THREE.Color()
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.9, 0.55, 0)
    composer.addPass(bloom)
    composer.addPass(new OutputPass())

    // The particles: positions are blended from the models each frame.
    const geom = new THREE.BufferGeometry()
    const posAttr = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage)
    const colAttr = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage)
    geom.setAttribute('position', posAttr)
    geom.setAttribute('aColor', colAttr)
    const size = new Float32Array(COUNT)
    const phase = new Float32Array(COUNT)
    const scatter = new Float32Array(COUNT * 3) // where each particle flies while models change
    let seed = 97
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < COUNT; i++) {
      size[i] = 0.5 + rnd() * rnd() * 2.2
      phase[i] = rnd()
      const p = onSphere(rnd, 1.2 + rnd() * 2.6)
      scatter.set(p, i * 3)
    }
    geom.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
    const uniforms = { uTime: { value: 0 }, uSize: { value: 30 }, uOpacity: { value: 1 } }
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false })
    const points = new THREE.Points(geom, mat)
    points.frustumCulled = false
    scene.add(points)

    // Far dust for depth.
    const dustGeom = new THREE.BufferGeometry()
    const dustPos = new Float32Array(DUST * 3)
    const dustCol = new Float32Array(DUST * 3)
    const dustSize = new Float32Array(DUST)
    const dustPhase = new Float32Array(DUST)
    for (let i = 0; i < DUST; i++) {
      dustPos.set([(rnd() - 0.5) * 30, (rnd() - 0.5) * 18, -4 - rnd() * 14], i * 3)
      dustSize[i] = 0.6 + rnd() * 1.4
      dustPhase[i] = rnd()
    }
    dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPos, 3))
    dustGeom.setAttribute('aColor', new THREE.BufferAttribute(dustCol, 3))
    dustGeom.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1))
    dustGeom.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 1))
    const dustUniforms = { uTime: uniforms.uTime, uSize: { value: 30 }, uOpacity: { value: 0.5 } }
    const dustMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: dustUniforms, transparent: true, depthWrite: false })
    const dust = new THREE.Points(dustGeom, dustMat)
    dust.frustumCulled = false
    scene.add(dust)

    // ── Theme ──
    let shapes
    let light = false
    function applyTheme() {
      const theme = readTheme()
      light = theme.light
      const P = palette(theme)
      scene.background.set(theme.bg)
      const blend = theme.light ? THREE.NormalBlending : THREE.AdditiveBlending
      mat.blending = blend
      dustMat.blending = blend
      mat.needsUpdate = dustMat.needsUpdate = true
      // On a light page the background itself is brighter than any threshold: bloom
      // would wash it all to white, so the particles go without.
      bloom.enabled = !theme.light
      const dc = theme.light ? P.gold : P.goldL
      for (let i = 0; i < DUST; i++) {
        const c = i % 5 === 0 ? P.green : i % 7 === 0 ? P.red : dc
        dustCol.set([c.r, c.g, c.b], i * 3)
      }
      dustGeom.attributes.aColor.needsUpdate = true
      shapes = buildShapes(COUNT, P)
    }
    applyTheme()

    // ── State ──
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const look = lookOf(chaptersRef.current[0])
    const pointer = { x: 0, y: 0, sx: 0, sy: 0 }
    let W = 1
    let H = 1
    let dpr = 1
    let clock = reduced ? 2 : 0
    let last = performance.now()
    let raf = 0
    let inView = true
    let lost = false
    const v = new THREE.Vector3()

    function tag(name, x, y, z, opacity) {
      const el = tags.current[name]
      if (!el) return
      v.set(x, y, z).applyMatrix4(points.matrixWorld).project(camera)
      const show = v.z < 1 && opacity > 0.02
      el.style.opacity = show ? String(Math.min(1, opacity)) : '0'
      if (show) el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -50%)`
    }

    function frame(now) {
      raf = 0
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
      last = now
      if (!reduced) clock += dt
      uniforms.uTime.value = clock

      const target = targetLook(chaptersRef.current, H, lookOf)
      const k = reduced ? 1 : 1 - Math.exp(-3.5 * dt)
      for (const key of Object.keys(target)) look[key] += (target[key] - look[key]) * k
      const kp = reduced ? 0 : 1 - Math.exp(-2.5 * dt)
      pointer.sx += (pointer.x - pointer.sx) * kp
      pointer.sy += (pointer.y - pointer.sy) * kp

      // ── Blend the models ──
      let total = 0
      let top = 0
      const active = []
      for (const name of MODELS) {
        const w = look[name]
        if (w > 0.003) {
          active.push([shapes[name], w])
          total += w
          top = Math.max(top, w)
        }
      }
      for (const [s] of active) s.animate?.(clock, s)
      const chaos = total ? 1 - top / total : 0 // 0 settled, 0.5 halfway between two
      const burst = Math.sin(Math.min(1, chaos * 2) * Math.PI * 0.5) * 1.6
      const swirl = clock * 0.6
      const cs = Math.cos(swirl)
      const sn = Math.sin(swirl)
      const P = posAttr.array
      const C = colAttr.array
      for (let i = 0; i < COUNT * 3; i += 3) {
        let x = 0
        let y = 0
        let z = 0
        let r = 0
        let g = 0
        let b = 0
        for (const [s, w] of active) {
          const f = w / total
          x += s.live[i] * f
          y += s.live[i + 1] * f
          z += s.live[i + 2] * f
          r += s.col[i] * f
          g += s.col[i + 1] * f
          b += s.col[i + 2] * f
        }
        if (burst > 0.001) {
          const sx = scatter[i]
          const sz = scatter[i + 2]
          x += (sx * cs - sz * sn) * burst
          y += scatter[i + 1] * burst
          z += (sx * sn + sz * cs) * burst
        }
        P[i] = x
        P[i + 1] = y
        P[i + 2] = z
        C[i] = r
        C[i + 1] = g
        C[i + 2] = b
      }
      posAttr.needsUpdate = true
      colAttr.needsUpdate = true
      points.rotation.y = 0.22 * Math.sin(clock * 0.2) + pointer.sx * 0.25
      points.rotation.x = 0.06 + pointer.sy * 0.12
      dust.rotation.y = clock * 0.01

      // ── Camera: the model framed in the free part of the screen ──
      const narrow = W < 768
      const rx = narrow ? 0.04 * W : look.rx * W
      const rw = narrow ? 0.92 * W : look.rw * W
      const ry = narrow ? 0.07 * H : 0.12 * H
      const rh = narrow ? 0.42 * H : 0.76 * H
      camera.aspect = rw / rh
      const vf = THREE.MathUtils.degToRad(camera.fov) / 2
      const hf = Math.atan(Math.tan(vf) * camera.aspect)
      const dist = (RADIUS * look.zoom) / Math.sin(Math.min(vf, hf))
      camera.position.set(0, 0.25, dist)
      camera.lookAt(0, 0, 0)
      camera.setViewOffset(rw, rh, -rx, -ry, W, H)
      uniforms.uSize.value = 34 * dpr * (rh / 700)
      dustUniforms.uSize.value = uniforms.uSize.value
      uniforms.uOpacity.value = (light ? 0.85 : 1) * (1 - 0.35 * look.dim)

      composer.render()

      // ── Labels ──
      tag('fear', -1.0, 1.55, 0, look.brain * 1.4 - 0.4)
      tag('greed', 1.0, 1.55, 0, look.brain * 1.4 - 0.4)
      const steps = shapes.path.labels
      tag('learn', steps[0][0], steps[0][1] - 0.6, 0, look.path * 1.4 - 0.4)
      tag('practice', steps[1][0], steps[1][1] - 0.6, 0, look.path * 1.4 - 0.4)
      tag('trade', steps[2][0], steps[2][1] - 0.6, 0, look.path * 1.4 - 0.4)

      if (!reduced && inView && !document.hidden && !lost) raf = requestAnimationFrame(frame)
    }
    const kick = () => {
      if (!raf && !lost) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }

    function resize() {
      const r = wrapRef.current.getBoundingClientRect()
      W = Math.max(1, r.width)
      H = Math.max(1, r.height)
      dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75)
      renderer.setPixelRatio(dpr)
      renderer.setSize(W, H, false)
      composer.setPixelRatio(dpr)
      composer.setSize(W, H)
      kick()
    }
    resize()

    const ro = new ResizeObserver(resize)
    ro.observe(wrapRef.current)
    const onScroll = () => reduced && kick()
    addEventListener('scroll', onScroll, { passive: true })
    const onPointer = (e) => {
      pointer.x = (e.clientX / innerWidth) * 2 - 1
      pointer.y = (e.clientY / innerHeight) * 2 - 1
    }
    addEventListener('pointermove', onPointer, { passive: true })
    const onVisible = () => !document.hidden && inView && kick()
    document.addEventListener('visibilitychange', onVisible)
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting
      if (inView) kick()
    })
    io.observe(canvas)
    const mo = new MutationObserver(() => {
      applyTheme()
      kick()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const onLost = (e) => {
      e.preventDefault()
      lost = true
      failRef.current?.()
    }
    canvas.addEventListener('webglcontextlost', onLost)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      mo.disconnect()
      removeEventListener('scroll', onScroll)
      removeEventListener('pointermove', onPointer)
      document.removeEventListener('visibilitychange', onVisible)
      canvas.removeEventListener('webglcontextlost', onLost)
      geom.dispose()
      dustGeom.dispose()
      mat.dispose()
      dustMat.dispose()
      bloom.dispose()
      composer.dispose()
      renderer.dispose()
    }
  }, [])

  const label = 'pointer-events-none absolute left-0 top-0 whitespace-nowrap text-sm font-black will-change-transform'
  const ref = (name) => (el) => {
    tags.current[name] = el
  }
  const glow = (c) => ({ opacity: 0, color: c, textShadow: `0 0 14px ${c}` })
  return (
    <div ref={wrapRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <span ref={ref('fear')} className={label} style={glow('var(--green)')}>ترس</span>
      <span ref={ref('greed')} className={label} style={glow('var(--red)')}>طمع</span>
      <span ref={ref('learn')} className={label} style={glow('var(--gold)')}>یادگیری</span>
      <span ref={ref('practice')} className={label} style={glow('var(--gold)')}>تمرین</span>
      <span ref={ref('trade')} className={label} style={glow('var(--gold)')}>همراهی</span>
    </div>
  )
}
