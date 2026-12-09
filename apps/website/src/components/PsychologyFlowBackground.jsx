'use client'

import { useEffect, useRef } from 'react'

/**
 * Simplex Noise 3D Implementation for fluid particle flow field
 * Inspired by https://kiawosch.co/psychology/
 */
class SimplexNoise {
  constructor() {
    this.F3 = 1 / 3
    this.G3 = 1 / 6
    this.p = new Uint8Array(256)
    this.perm = new Uint8Array(512)
    this.permMod12 = new Uint8Array(512)
    for (let i = 0; i < 256; i++) {
      this.p[i] = Math.floor(Math.random() * 256)
    }
    for (let i = 0; i < 512; i++) {
      this.perm[i] = this.p[i & 255]
      this.permMod12[i] = this.perm[i] % 12
    }
    this.grad3 = new Float32Array([
      1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
      1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
      0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1,
    ])
  }

  noise3D(x, y, z) {
    const { F3, G3, perm, permMod12, grad3 } = this
    let n0, n1, n2, n3
    const s = (x + y + z) * F3
    const i = Math.floor(x + s)
    const j = Math.floor(y + s)
    const k = Math.floor(z + s)
    const t = (i + j + k) * G3
    const X0 = i - t
    const Y0 = j - t
    const Z0 = k - t
    const x0 = x - X0
    const y0 = y - Y0
    const z0 = z - Z0

    let i1, j1, k1, i2, j2, k2
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0 }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1 }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1 }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1 }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1 }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0 }
    }

    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3
    const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3
    const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3

    const ii = i & 255, jj = j & 255, kk = k & 255

    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0
    if (t0 < 0) n0 = 0
    else {
      t0 *= t0
      const gi0 = permMod12[ii + perm[jj + perm[kk]]] * 3
      n0 = t0 * t0 * (grad3[gi0] * x0 + grad3[gi0 + 1] * y0 + grad3[gi0 + 2] * z0)
    }

    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1
    if (t1 < 0) n1 = 0
    else {
      t1 *= t1
      const gi1 = permMod12[ii + i1 + perm[jj + j1 + perm[kk + k1]]] * 3
      n1 = t1 * t1 * (grad3[gi1] * x1 + grad3[gi1 + 1] * y1 + grad3[gi1 + 2] * z1)
    }

    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2
    if (t2 < 0) n2 = 0
    else {
      t2 *= t2
      const gi2 = permMod12[ii + i2 + perm[jj + j2 + perm[kk + k2]]] * 3
      n2 = t2 * t2 * (grad3[gi2] * x2 + grad3[gi2 + 1] * y2 + grad3[gi2 + 2] * z2)
    }

    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3
    if (t3 < 0) n3 = 0
    else {
      t3 *= t3
      const gi3 = permMod12[ii + 1 + perm[jj + 1 + perm[kk + 1]]] * 3
      n3 = t3 * t3 * (grad3[gi3] * x3 + grad3[gi3 + 1] * y3 + grad3[gi3 + 2] * z3)
    }

    return 32 * (n0 + n1 + n2 + n3)
  }
}

export default function PsychologyFlowBackground() {
  const canvasRef = useRef(null)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let raf
    let W, H
    let time = 0

    const noise = new SimplexNoise()
    const particles = []
    const particleCount = 750

    const getTheme = () =>
      document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
    let isLight = getTheme() === 'light'

    function resize() {
      W = canvas.offsetWidth || window.innerWidth
      H = canvas.offsetHeight || window.innerHeight
      canvas.width = W
      canvas.height = H
    }

    function initParticles() {
      particles.length = 0
      for (let i = 0; i < particleCount; i++) {
        particles.push({
          x: Math.random() * W,
          y: Math.random() * H,
          life: Math.random() * 140 + 50,
          maxLife: 190,
          size: Math.random() * 0.7 + 0.45,
          speed: Math.random() * 0.35 + 0.5,
        })
      }
    }

    function rootBg() {
      try {
        return getComputedStyle(canvas).getPropertyValue('--bg').trim()
      } catch {
        return isLight ? '#fafafa' : '#050505'
      }
    }

    function updateTheme() {
      isLight = getTheme() === 'light'
      const bg = rootBg() || (isLight ? '#fafafa' : '#050505')
      canvas.style.background = bg
      if (W && H) {
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, W, H)
      }
    }

    function draw() {
      ctx.fillStyle = isLight
        ? 'rgba(250, 250, 250, 0.22)'
        : 'rgba(5, 5, 5, 0.18)'
      ctx.fillRect(0, 0, W, H)

      const base = isLight ? '184, 135, 40' : '195, 142, 24'
      const shadow = isLight ? 'rgba(184, 135, 40, 0.22)' : 'rgba(163, 116, 21, 0.35)'

      particles.forEach((p) => {
        const angle = noise.noise3D(p.x / 340, p.y / 340, time) * Math.PI * 2
        p.x += Math.cos(angle) * p.speed
        p.y += Math.sin(angle) * p.speed
        p.life--

        if (p.x < 0 || p.x > W || p.y < 0 || p.y > H || p.life <= 0) {
          p.x = Math.random() * W
          p.y = Math.random() * H
          p.life = Math.random() * 140 + 50
          p.maxLife = p.life
        }

        const alpha = Math.min(1, Math.max(0, p.life / p.maxLife)) * 0.65
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${base}, ${alpha})`
        ctx.shadowColor = shadow
        ctx.shadowBlur = 3
        ctx.fill()
      })

      time += 0.0016
      raf = requestAnimationFrame(draw)
    }

    const observer = new MutationObserver(updateTheme)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    resize()
    initParticles()
    updateTheme()
    draw()

    const onResize = () => {
      resize()
      initParticles()
    }
    window.addEventListener('resize', onResize)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      observer.disconnect()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        pointerEvents: 'none',
        background: 'var(--bg)',
        opacity: 0.9,
      }}
      aria-hidden="true"
    />
  )
}
