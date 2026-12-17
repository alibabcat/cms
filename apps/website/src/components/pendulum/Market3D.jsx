'use client'

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { createMarket, readTheme, targetLook } from './PendulumChart.jsx'

/**
 * The پاندولیسم landing's background in 3D: the same live market as PendulumChart.jsx,
 * built as a trading desk in space. Extruded candles and a glowing price ribbon, an RSI
 * pane with its fear and greed zones, an order book ladder beside the price, a volume
 * carpet on a receding floor and the tape's ticks rising in the distance.
 *
 * The pendulums are not simulated: each bob sits on its pane's latest value (the last
 * price, the current RSI), exactly as in the 2D chart, so they swing with the market.
 *
 * `chapters`: [{ id, side, focus?, view? }]. As each page section reaches the middle of
 * the viewport, the camera flies to that chapter's `view` (VIEWS below) and frames the
 * scene in the part of the screen its card leaves free (`side`).
 *
 * All text is HTML laid over the canvas (WebGL can't shape Persian letters).
 * `onFail` is called if WebGL can't start or its context is lost; the caller then shows
 * the 2D chart instead.
 */

const N = 40 // candles on screen, the newest still forming
const SP = 0.2 // world units per candle
const BAR_SEC = 0.85 // seconds per candle, as in the 2D chart
const PIVOT_X = 3 // the price pendulum's pivot
const L = 1.25 // its arm
const PLOT_R = PIVOT_X - L // the newest candle stops here, where the bob can reach
const P_LO = -0.1 // the price pane, in world y
const P_HI = 2.6
const R_LO = -2.35 // the RSI pane
const R_HI = -1
const LR = 0.7 // the RSI pendulum's arm
const FLOOR = -3.2
const LEVELS = 26 // order book levels
const TICKS_N = 260 // rising tape particles
const RADIUS = 6 // the scene's framing radius
const X_LEFT = PLOT_R - SP * (N + 0.5)

// Where the camera looks from in each chapter: target, direction (from the target), zoom.
const VIEWS = {
  wide: { t: [-0.4, 0, 0.3], d: [0.5, 0.22, 1], z: 0.78 },
  pendulum: { t: [2.2, 1.2, 0], d: [0.42, 0.12, 1], z: 0.42 },
  high: { t: [-0.6, 0, 0], d: [-0.55, 0.6, 1], z: 0.92 },
  rsi: { t: [0.2, -1.9, 0.4], d: [0.3, 0.3, 1], z: 0.52 },
  depth: { t: [1.4, -0.2, -0.4], d: [1, 0.42, 0.5], z: 0.72 },
  far: { t: [-0.4, 0, 0], d: [0, 0.18, 1], z: 1.3 },
}
// [x, width] of the screen the scene is framed in, as shares of the viewport.
const SIDES = { left: [0.07, 0.43], right: [0.53, 0.43], full: [0.08, 0.84] }

function lookOf(c) {
  const v = VIEWS[c?.view] || VIEWS.wide
  const [rx, rw] = SIDES[c?.side] || SIDES.full
  const len = Math.hypot(...v.d)
  return {
    rx,
    rw,
    tx: v.t[0],
    ty: v.t[1],
    tz: v.t[2],
    dx: v.d[0] / len,
    dy: v.d[1] / len,
    dz: v.d[2] / len,
    z: v.z,
    pend: c?.focus === 'pendulum' ? 1 : 0,
    rsi: c?.focus === 'rsi' ? 1 : 0,
    dim: c?.focus === 'dim' ? 1 : 0,
    depth: c?.view === 'depth' ? 1 : 0,
  }
}

// ─── Building blocks ────────────────────────────────────────────────────────

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** A flat strip along `count` points: positions are written each frame by `ribbon()`. */
function ribbonGeometry(count, withColor) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3))
  if (withColor) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 8), 4))
  const idx = []
  for (let i = 0; i < count - 1; i++) {
    const a = 2 * i
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  g.setIndex(idx)
  return g
}

/** Lay a strip of width `w` along points [x, y] (in the plane z). */
function ribbon(geom, pts, w, z) {
  const pos = geom.attributes.position.array
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[Math.max(0, i - 1)]
    const [x1, y1] = pts[Math.min(pts.length - 1, i + 1)]
    const len = Math.hypot(x1 - x0, y1 - y0) || 1
    const nx = (-(y1 - y0) / len) * (w / 2)
    const ny = ((x1 - x0) / len) * (w / 2)
    const [x, y] = pts[i]
    pos.set([x + nx, y + ny, z, x - nx, y - ny, z], i * 6)
  }
  geom.attributes.position.needsUpdate = true
  geom.computeBoundingSphere()
}

function dashedLine(points, color, opacity, dash = 0.08, gap = 0.08) {
  const g = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p)))
  const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color, dashSize: dash, gapSize: gap, transparent: true, opacity }))
  line.computeLineDistances()
  return line
}

/** A pendulum in the chart's plane: arm, pivot ring, bob, its halo and the arc it can travel. */
function makePendulum(scene, glowTex, radius) {
  const metal = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.7, emissiveIntensity: 0.5 })
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 8), metal)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 10, 32), metal)
  const bobMat = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.6, emissiveIntensity: 0.9 })
  const bob = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), bobMat)
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false }))
  const arcPts = []
  for (let a = Math.PI - 1.25; a <= Math.PI + 1.25; a += 0.04) arcPts.push([Math.cos(a), Math.sin(a), 0])
  const arc = dashedLine(arcPts, 0xffffff, 0.3, 0.035, 0.045)
  scene.add(arm, ring, bob, glow, arc)
  return { arm, ring, bob, glow, arc, metal, bobMat }
}

const UP = new THREE.Vector3(0, 1, 0)
const tmpV = new THREE.Vector3()

/** Hang the bob on the value `y` from a pivot at (px, py): the arm keeps its length. */
function placePendulum(p, px, py, len, y, z = 0.1) {
  const dy = Math.max(-0.95 * len, Math.min(0.95 * len, y - py))
  const bx = px - Math.sqrt(len * len - dy * dy)
  const by = py + dy
  p.ring.position.set(px, py, z)
  p.bob.position.set(bx, by, z)
  p.glow.position.set(bx, by, z + 0.01)
  p.arm.position.set((px + bx) / 2, (py + by) / 2, z)
  tmpV.set(bx - px, by - py, 0).normalize()
  p.arm.quaternion.setFromUnitVectors(UP, tmpV)
  p.arm.scale.set(1, len, 1)
  p.arc.position.set(px, py, z - 0.01)
  p.arc.scale.setScalar(len)
  return [bx, by]
}

// ─── Component ──────────────────────────────────────────────────────────────

export default function Market3D({ chapters = [], onFail }) {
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
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
    } catch {
      failRef.current?.()
      return
    }
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace

    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(0x000000, 10, 30)
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120)
    const glowTex = glowTexture()
    const market = createMarket()
    const col = new THREE.Color()
    const col2 = new THREE.Color()
    const m4 = new THREE.Matrix4()
    const q0 = new THREE.Quaternion()
    const pos = new THREE.Vector3()
    const scl = new THREE.Vector3()

    // Light: a soft fill, a key from the upper right and a gold lamp that rides the bob.
    scene.add(new THREE.AmbientLight(0xffffff, 0.7))
    const key = new THREE.DirectionalLight(0xffffff, 1.6)
    key.position.set(5, 7, 8)
    scene.add(key)
    const rim = new THREE.DirectionalLight(0xffffff, 0.6)
    rim.position.set(-6, 2, -6)
    scene.add(rim)
    const lamp = new THREE.PointLight(0xffffff, 6, 5, 1.4)
    scene.add(lamp)

    // Candles glow a little in their own colour, so they read on a dark page.
    const candleMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.15 })
    candleMat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance += vColor.rgb * 0.35;\n#endif',
      )
    }
    const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), candleMat, N)
    const wicks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), candleMat, N)
    for (const m of [bodies, wicks]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.setColorAt(0, col.set(0xffffff))
      m.frustumCulled = false
      scene.add(m)
    }

    // The price: a gold ribbon, a wide soft glow under it and a fading area down to the pane.
    const priceGeom = ribbonGeometry(N + 1)
    const priceMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true })
    const priceLine = new THREE.Mesh(priceGeom, priceMat)
    const haloGeom = ribbonGeometry(N + 1)
    const haloMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.16, depthWrite: false })
    const halo = new THREE.Mesh(haloGeom, haloMat)
    const areaGeom = ribbonGeometry(N + 1, true)
    const areaMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, vertexColors: true, depthWrite: false })
    const area = new THREE.Mesh(areaGeom, areaMat)
    for (const m of [priceLine, halo, area]) {
      m.frustumCulled = false
      scene.add(m)
    }

    // The level the price swings around.
    const eq = dashedLine([[X_LEFT, 0, 0], [PIVOT_X, 0, 0]], 0xffffff, 0.35, 0.1, 0.09)
    scene.add(eq)

    const pricePend = makePendulum(scene, glowTex, 0.1)
    const rsiPend = makePendulum(scene, glowTex, 0.075)

    // RSI: a line coloured by its zone, the 70/50/30 levels and the two zones.
    const rsiGeom = ribbonGeometry(N + 1, true)
    const rsiLine = new THREE.Mesh(rsiGeom, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true, transparent: true }))
    rsiLine.frustumCulled = false
    scene.add(rsiLine)
    const yR = (v) => R_LO + (v / 100) * (R_HI - R_LO)
    const zoneW = PLOT_R + 2 * LR - X_LEFT
    const zoneX = X_LEFT + zoneW / 2
    const zoneMat = (o) => new THREE.MeshBasicMaterial({ transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide })
    const greed = new THREE.Mesh(new THREE.PlaneGeometry(zoneW, yR(100) - yR(70)), zoneMat(0.1))
    greed.position.set(zoneX, (yR(100) + yR(70)) / 2, -0.05)
    const fear = new THREE.Mesh(new THREE.PlaneGeometry(zoneW, yR(30) - yR(0)), zoneMat(0.1))
    fear.position.set(zoneX, (yR(30) + yR(0)) / 2, -0.05)
    scene.add(greed, fear)
    const rsiLevels = [70, 50, 30].map((v) => {
      const l = dashedLine([[X_LEFT, yR(v), -0.02], [PLOT_R + 2 * LR, yR(v), -0.02]], 0xffffff, v === 50 ? 0.18 : 0.4, 0.07, 0.07)
      scene.add(l)
      return l
    })

    // The order book: resting orders by price level, sellers above the price, buyers below.
    const bookMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1, transparent: true, opacity: 0.85 })
    bookMat.onBeforeCompile = candleMat.onBeforeCompile
    const book = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bookMat, LEVELS)
    book.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    book.setColorAt(0, col.set(0xffffff))
    book.frustumCulled = false
    scene.add(book)

    // Volume: a carpet of bars lying on the floor in front of the chart.
    const volMat = new THREE.MeshStandardMaterial({ roughness: 0.6, transparent: true, opacity: 0.7 })
    volMat.onBeforeCompile = candleMat.onBeforeCompile
    const vol = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), volMat, N)
    vol.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    vol.setColorAt(0, col.set(0xffffff))
    vol.frustumCulled = false
    scene.add(vol)

    const grid = new THREE.GridHelper(48, 96)
    grid.position.y = FLOOR
    grid.material.transparent = true
    scene.add(grid)

    // The tape: ticks rising slowly in the distance.
    const tickPos = new Float32Array(TICKS_N * 3)
    const tickCol = new Float32Array(TICKS_N * 3)
    const tickUp = []
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < TICKS_N; i++) {
      tickPos.set([-11 + rnd() * 22, FLOOR + rnd() * 8, -9 + rnd() * 7.5], i * 3)
      tickUp.push(rnd() < 0.55)
    }
    const tickGeom = new THREE.BufferGeometry()
    tickGeom.setAttribute('position', new THREE.BufferAttribute(tickPos, 3))
    tickGeom.setAttribute('color', new THREE.BufferAttribute(tickCol, 3))
    const tickMat = new THREE.PointsMaterial({ size: 0.09, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, opacity: 0.8 })
    const ticks = new THREE.Points(tickGeom, tickMat)
    ticks.frustumCulled = false
    scene.add(ticks)

    // ── Theme ──
    let theme
    function applyTheme() {
      theme = readTheme()
      const glowBlend = theme.light ? THREE.NormalBlending : THREE.AdditiveBlending
      scene.fog.color.set(theme.bg)
      for (const m of [priceMat, pricePend.metal, rsiPend.metal]) m.color.set(theme.gold)
      pricePend.metal.emissive.set(theme.gold)
      rsiPend.metal.emissive.set(theme.gold)
      pricePend.bobMat.color.set(theme.goldLight)
      pricePend.bobMat.emissive.set(theme.gold)
      haloMat.color.set(theme.goldLight)
      haloMat.blending = glowBlend
      lamp.color.set(theme.gold)
      for (const p of [pricePend, rsiPend]) {
        p.glow.material.blending = glowBlend
        p.arc.material.color.set(theme.gold)
      }
      pricePend.glow.material.color.set(theme.gold)
      eq.material.color.set(theme.gold)
      greed.material.color.set(theme.red)
      fear.material.color.set(theme.green)
      for (const l of rsiLevels) l.material.color.set(theme.muted)
      grid.material.color.set(theme.grid)
      grid.material.opacity = theme.light ? 0.9 : 0.55
      tickMat.blending = glowBlend
      const up = new THREE.Color(theme.green)
      const down = new THREE.Color(theme.red)
      for (let i = 0; i < TICKS_N; i++) (tickUp[i] ? up : down).toArray(tickCol, i * 3)
      tickGeom.attributes.color.needsUpdate = true
      for (const m of [haloMat, areaMat, tickMat, pricePend.glow.material, rsiPend.glow.material]) m.needsUpdate = true
    }
    applyTheme()

    // ── State ──
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const look = { ...lookOf(chaptersRef.current[0]), lo: null, hi: null }
    const pointer = { x: 0, y: 0, sx: 0, sy: 0 }
    let W = 1
    let H = 1
    let t = reduced ? 0.6 : 0
    let clock = 0
    let last = performance.now()
    let raf = 0
    let inView = true
    let lost = false
    const pricePts = Array.from({ length: N + 1 }, () => [0, 0])
    const areaPts = Array.from({ length: N + 1 }, () => [0, 0])
    const rsiPts = Array.from({ length: N + 1 }, () => [0, 0])
    const fmtPrice = new Intl.NumberFormat('fa-IR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    const fmtInt = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 })
    const shown = {}

    /** Put an HTML label on a world point; hide it when it falls behind the camera. */
    function tag(name, x, y, z, text, opacity = 1) {
      const el = tags.current[name]
      if (!el) return
      tmpV.set(x, y, z).project(camera)
      const visible = tmpV.z < 1 && opacity > 0.02
      el.style.opacity = visible ? String(opacity) : '0'
      if (!visible) return
      el.style.transform = `translate(${((tmpV.x + 1) / 2) * W}px, ${((1 - tmpV.y) / 2) * H}px)`
      if (text !== undefined && shown[name] !== text) {
        shown[name] = text
        el.textContent = text
      }
    }

    function frame(now) {
      raf = 0
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
      last = now
      if (!reduced) {
        clock += dt
        t += dt / BAR_SEC
        while (t >= 1) {
          t -= 1
          market.advance()
        }
      }

      // ── Camera: fly towards the chapter on screen ──
      const target = targetLook(chaptersRef.current, H, lookOf)
      const k = reduced ? 1 : 1 - Math.exp(-3.2 * dt)
      for (const key of Object.keys(target)) look[key] += (target[key] - look[key]) * k
      const kp = reduced ? 0 : 1 - Math.exp(-2.5 * dt)
      pointer.sx += (pointer.x - pointer.sx) * kp
      pointer.sy += (pointer.y - pointer.sy) * kp

      const narrow = W < 768
      const rx = narrow ? 0.02 * W : look.rx * W
      const rw = narrow ? 0.96 * W : look.rw * W
      const ry = narrow ? 0.06 * H : 0.1 * H
      const rh = narrow ? 0.44 * H : 0.8 * H
      camera.aspect = rw / rh
      const vf = THREE.MathUtils.degToRad(camera.fov) / 2
      const hf = Math.atan(Math.tan(vf) * camera.aspect)
      const dist = (RADIUS * look.z) / Math.sin(Math.min(vf, hf))
      tmpV.set(look.dx + pointer.sx * 0.12, look.dy - pointer.sy * 0.07, look.dz).normalize()
      camera.position.set(look.tx + tmpV.x * dist, look.ty + tmpV.y * dist, look.tz + tmpV.z * dist)
      camera.lookAt(look.tx, look.ty, look.tz)
      camera.setViewOffset(rw, rh, -rx, -ry, W, H)
      scene.fog.near = dist * 0.85
      scene.fog.far = dist + 22

      // ── Market → scene ──
      const list = market.bars.slice(-(N - 1))
      list.push(market.forming(t))
      let lo = Infinity
      let hi = -Infinity
      let vmax = 1e-6
      for (const b of list) {
        lo = Math.min(lo, b.low)
        hi = Math.max(hi, b.high)
        vmax = Math.max(vmax, b.high - b.low)
      }
      const pad = (hi - lo) * 0.12
      const ease = reduced || look.lo === null ? 1 : 1 - Math.exp(-3 * dt)
      look.lo = look.lo === null ? lo - pad : look.lo + (lo - pad - look.lo) * ease
      look.hi = look.hi === null ? hi + pad : look.hi + (hi + pad - look.hi) * ease
      const yP = (v) => P_LO + ((v - look.lo) / (look.hi - look.lo || 1)) * (P_HI - P_LO)
      const mid = (P_LO + P_HI) / 2
      const up = col.set(theme.green).clone()
      const down = col.set(theme.red).clone()
      const bg = new THREE.Color(theme.bg)

      for (let j = 0; j < N; j++) {
        const b = list[j]
        const age = N - 1 - j
        const x = PLOT_R - SP * (age + 0.5 + t)
        const yo = yP(b.open)
        const yc = yP(b.close)
        const fade = 0.3 + 0.7 * Math.pow(1 - age / N, 0.8)
        col2.copy(bg).lerp(b.close >= b.open ? up : down, fade)

        pos.set(x, (yo + yc) / 2, 0)
        scl.set(SP * 0.62, Math.max(Math.abs(yc - yo), 0.012), SP * 0.62)
        bodies.setMatrixAt(j, m4.compose(pos, q0, scl))
        bodies.setColorAt(j, col2)
        const yh = yP(b.high)
        const yl = yP(b.low)
        pos.set(x, (yh + yl) / 2, 0)
        scl.set(0.018, Math.max(yh - yl, 0.012), 0.018)
        wicks.setMatrixAt(j, m4.compose(pos, q0, scl))
        wicks.setColorAt(j, col2)

        const vl = 0.2 + ((b.high - b.low) / vmax) * 1.6
        pos.set(x, FLOOR + 0.025, 0.45 + vl / 2)
        scl.set(SP * 0.7, 0.05, vl)
        vol.setMatrixAt(j, m4.compose(pos, q0, scl))
        vol.setColorAt(j, col2)

        pricePts[j][0] = x
        pricePts[j][1] = yc
        rsiPts[j][0] = x
        rsiPts[j][1] = yR(b.rsi)
      }
      for (const m of [bodies, wicks, vol]) {
        m.instanceMatrix.needsUpdate = true
        m.instanceColor.needsUpdate = true
      }

      // Pendulums: each bob on its pane's latest value.
      const now_ = list[N - 1]
      const [bx, by] = placePendulum(pricePend, PIVOT_X, mid, L, yP(now_.close))
      const rsi = now_.rsi
      const mood = rsi >= 70 ? theme.red : rsi <= 30 ? theme.green : theme.gold
      const [rbx, rby] = placePendulum(rsiPend, PLOT_R + LR, yR(50), LR, yR(rsi))
      rsiPend.bobMat.color.set(mood)
      rsiPend.bobMat.emissive.set(mood)
      rsiPend.glow.material.color.set(mood)
      const pulse = 1 + 0.08 * Math.sin(clock * 3)
      pricePend.glow.scale.setScalar((0.75 + 0.35 * look.pend) * pulse)
      rsiPend.glow.scale.setScalar((0.5 + 0.3 * look.rsi) * pulse)
      pricePend.arc.material.opacity = 0.25 + 0.55 * look.pend
      rsiPend.arc.material.opacity = 0.2 + 0.5 * look.rsi
      lamp.position.set(bx, by, 0.6)
      eq.position.y = mid

      pricePts[N][0] = bx
      pricePts[N][1] = by
      rsiPts[N][0] = rbx
      rsiPts[N][1] = rby
      ribbon(priceGeom, pricePts, 0.035, 0.08)
      ribbon(haloGeom, pricePts, 0.24, 0.075)
      // The area under the price: a strip from the line down to the pane's floor.
      {
        const p = areaGeom.attributes.position.array
        const c = areaGeom.attributes.color.array
        col.set(theme.gold)
        for (let i = 0; i <= N; i++) {
          const [x, y] = pricePts[i]
          p.set([x, y, -0.07, x, P_LO - 0.15, -0.07], i * 6)
          const a = 0.05 + 0.25 * Math.min(1, i / N)
          c.set([col.r, col.g, col.b, a, col.r, col.g, col.b, 0], i * 8)
        }
        areaGeom.attributes.position.needsUpdate = true
        areaGeom.attributes.color.needsUpdate = true
        areaGeom.computeBoundingSphere()
      }
      ribbon(rsiGeom, rsiPts, 0.028, 0.06)
      {
        const c = rsiGeom.attributes.color.array
        const g = new THREE.Color(theme.green)
        const r = new THREE.Color(theme.red)
        const n = new THREE.Color(theme.light ? theme.text : theme.goldLight)
        for (let i = 0; i <= N; i++) {
          const v = i === N ? rsi : list[i].rsi
          const cc = v >= 70 ? r : v <= 30 ? g : n
          const a = 0.35 + 0.65 * (i / N)
          c.set([cc.r, cc.g, cc.b, a, cc.r, cc.g, cc.b, a], i * 8)
        }
        rsiGeom.attributes.color.needsUpdate = true
      }
      greed.material.opacity = 0.05 + (rsi >= 70 ? 0.1 : 0) + 0.16 * look.rsi
      fear.material.opacity = 0.05 + (rsi <= 30 ? 0.1 : 0) + 0.16 * look.rsi

      // Order book: levels across the price pane, the biggest walls near the price.
      const yNow = yP(now_.close)
      const step = (P_HI - P_LO) / LEVELS
      const gUp = col.set(theme.green).clone()
      const gDn = col.set(theme.red).clone()
      for (let i = 0; i < LEVELS; i++) {
        const y = P_LO + step * (i + 0.5)
        const d = y - yNow
        const near = Math.exp(-(d * d) / 0.6)
        const n = 0.5 + 0.5 * Math.sin(i * 1.7 + clock * 0.55) * Math.sin(i * 0.63 - clock * 0.31)
        const len = Math.abs(d) < step * 0.5 ? 0.02 : 0.15 + (0.35 + 0.65 * n) * (0.4 + 1.2 * near)
        pos.set(PIVOT_X + 0.45 + len / 2, y, 0)
        scl.set(len, step * 0.66, 0.34)
        book.setMatrixAt(i, m4.compose(pos, q0, scl))
        book.setColorAt(i, col2.copy(bg).lerp(d > 0 ? gDn : gUp, 0.45 + 0.55 * near))
      }
      book.instanceMatrix.needsUpdate = true
      book.instanceColor.needsUpdate = true

      // The tape drifts up and wraps.
      if (!reduced) {
        for (let i = 0; i < TICKS_N; i++) {
          const iy = i * 3 + 1
          tickPos[iy] += dt * (0.12 + (i % 7) * 0.03)
          if (tickPos[iy] > FLOOR + 8) tickPos[iy] = FLOOR
        }
        tickGeom.attributes.position.needsUpdate = true
      }

      canvas.style.opacity = String(1 - 0.6 * look.dim)
      renderer.render(scene, camera)

      // ── Labels ──
      tag('price', bx + 0.14, by, 0.1, fmtPrice.format(2650 + now_.close * 38), 1 - 0.6 * look.dim)
      tag('rsi', rbx + 0.12, rby, 0.1, `RSI ${fmtInt.format(rsi)}`, 0.75 + 0.25 * look.rsi - 0.6 * look.dim)
      tag('greed', X_LEFT + 0.6, yR(85), 0, undefined, (0.35 + 0.65 * look.rsi) * (1 - look.dim))
      tag('fear', X_LEFT + 0.6, yR(15), 0, undefined, (0.35 + 0.65 * look.rsi) * (1 - look.dim))
      tag('asks', PIVOT_X + 0.45, P_HI + 0.3, 0, undefined, (0.25 + 0.75 * look.depth) * (1 - look.dim))
      tag('bids', PIVOT_X + 0.5, P_LO - 0.15, 0, undefined, (0.25 + 0.75 * look.depth) * (1 - look.dim))
      tag('volume', X_LEFT + 0.3, FLOOR + 0.05, 2.4, undefined, (0.15 + 0.85 * look.depth) * (1 - look.dim))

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
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
      renderer.setSize(W, H, false)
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
      scene.traverse((o) => {
        o.geometry?.dispose()
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
        for (const m of mats) m.dispose()
      })
      glowTex.dispose()
      renderer.dispose()
    }
  }, [])

  const pill = 'pointer-events-none absolute left-0 top-0 whitespace-nowrap will-change-transform'
  const setTag = (name) => (el) => {
    tags.current[name] = el
  }
  return (
    <div ref={wrapRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full transition-opacity duration-500" />
      <span
        ref={setTag('price')}
        dir="ltr"
        className={`${pill} -translate-y-1/2 rounded-md bg-[var(--gold)] px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-black shadow-[0_0_18px_var(--gold)]`}
        style={{ opacity: 0 }}
      />
      <span
        ref={setTag('rsi')}
        dir="ltr"
        className={`${pill} rounded-md border border-[var(--border-2)] bg-[color-mix(in_srgb,var(--card)_80%,transparent)] px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-[var(--text)]`}
        style={{ opacity: 0 }}
      />
      <span ref={setTag('greed')} className={`${pill} text-[11px] font-bold text-[var(--red)]`} style={{ opacity: 0 }}>
        طمع · اشباع خرید
      </span>
      <span ref={setTag('fear')} className={`${pill} text-[11px] font-bold text-[var(--green)]`} style={{ opacity: 0 }}>
        ترس · اشباع فروش
      </span>
      <span ref={setTag('asks')} className={`${pill} text-[11px] font-bold text-[var(--red)]`} style={{ opacity: 0 }}>
        فروشندگان · دفتر سفارش
      </span>
      <span ref={setTag('bids')} className={`${pill} text-[11px] font-bold text-[var(--green)]`} style={{ opacity: 0 }}>
        خریداران
      </span>
      <span ref={setTag('volume')} className={`${pill} text-[11px] font-bold text-[var(--muted)]`} style={{ opacity: 0 }}>
        حجم معاملات
      </span>
    </div>
  )
}
