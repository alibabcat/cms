'use client'

import { useEffect, useRef } from 'react'

/**
 * Ocean Waves + Golden Chart Wave Background:
 * An animated canvas rendering dark ocean swells, shimmering shoreline water waves,
 * and glowing golden candlestick price wave vectors blending into the tide.
 */
export default function WaveChartBackground() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let raf
    let W, H, dpr
    let frame = 0

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = canvas.clientWidth
      H = canvas.clientHeight
      canvas.width = W * dpr
      canvas.height = H * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    // Chart mock data points across the horizon
    const chartPoints = Array.from({ length: 48 }, (_, i) => ({
      xRatio: i / 47,
      baseY: 0.45 + Math.sin(i * 0.35) * 0.12 + Math.cos(i * 0.18) * 0.08,
      noise: (Math.random() - 0.5) * 0.04,
    }))

    function draw() {
      frame++
      ctx.clearRect(0, 0, W, H)

      // 1. Deep Ocean Sky & Water Gradient Background
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H)
      bgGrad.addColorStop(0, '#010403')
      bgGrad.addColorStop(0.4, '#03291f')
      bgGrad.addColorStop(0.7, '#07543a')
      bgGrad.addColorStop(1, '#010403')
      ctx.fillStyle = bgGrad
      ctx.fillRect(0, 0, W, H)

      // 2. Distant Horizon Glow
      const horizonY = H * 0.52
      const horizonGlow = ctx.createRadialGradient(W * 0.5, horizonY, 10, W * 0.5, horizonY, W * 0.6)
      horizonGlow.addColorStop(0, 'rgba(212, 175, 55, 0.15)')
      horizonGlow.addColorStop(0.4, 'rgba(13, 109, 77, 0.25)')
      horizonGlow.addColorStop(1, 'transparent')
      ctx.fillStyle = horizonGlow
      ctx.fillRect(0, 0, W, H)

      // 3. Layered Ocean Water Swells (3 Wave Layers)
      const waves = [
        { y: H * 0.62, amp: 22, freq: 0.008, speed: 0.018, color: 'rgba(4, 36, 27, 0.85)' },
        { y: H * 0.72, amp: 28, freq: 0.006, speed: 0.024, color: 'rgba(7, 84, 58, 0.9)' },
        { y: H * 0.84, amp: 34, freq: 0.0045, speed: 0.03, color: 'rgba(3, 41, 31, 0.98)' },
      ]

      waves.forEach((w, idx) => {
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(0, H)
        for (let x = 0; x <= W; x += 8) {
          const waveY =
            w.y +
            Math.sin(x * w.freq + frame * w.speed) * w.amp +
            Math.cos(x * w.freq * 0.5 + frame * w.speed * 0.8) * (w.amp * 0.4)
          ctx.lineTo(x, waveY)
        }
        ctx.lineTo(W, H)
        ctx.closePath()
        ctx.fillStyle = w.color
        ctx.fill()

        // Water crest shimmer line (Golden/Cyan reflection)
        ctx.strokeStyle = idx === 1 ? 'rgba(212, 175, 55, 0.22)' : 'rgba(47, 191, 143, 0.12)'
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.restore()
      })

      // 4. Golden Chart Wave (Rolling over the Ocean horizon)
      ctx.save()
      ctx.beginPath()

      const goldPoints = chartPoints.map((pt) => {
        const x = pt.xRatio * W
        const oceanMod = Math.sin(x * 0.006 + frame * 0.02) * 16
        const y = pt.baseY * H + pt.noise * H + oceanMod
        return { x, y }
      })

      goldPoints.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x, p.y)
        else {
          const prev = goldPoints[i - 1]
          const mx = (prev.x + p.x) / 2
          const my = (prev.y + p.y) / 2
          ctx.quadraticCurveTo(prev.x, prev.y, mx, my)
        }
      })

      ctx.strokeStyle = 'rgba(230, 184, 64, 0.65)'
      ctx.lineWidth = 2
      ctx.shadowColor = 'rgba(230, 184, 64, 0.5)'
      ctx.shadowBlur = 12
      ctx.stroke()

      // Candlestick markers riding the ocean wave
      chartPoints.forEach((pt, i) => {
        if (i % 3 !== 0) return
        const p = goldPoints[i]
        const candleH = 14 + Math.sin(i + frame * 0.04) * 8
        const isUp = i % 6 === 0

        ctx.save()
        ctx.strokeStyle = isUp ? '#f0c445' : '#e6b840'
        ctx.fillStyle = isUp ? 'rgba(255, 215, 0, 0.85)' : '#03291f'
        ctx.lineWidth = 1.2
        ctx.shadowColor = '#f0c445'
        ctx.shadowBlur = 6

        // Wick
        ctx.beginPath()
        ctx.moveTo(p.x, p.y - candleH * 0.8)
        ctx.lineTo(p.x, p.y + candleH * 0.8)
        ctx.stroke()

        // Body
        ctx.fillRect(p.x - 3.5, p.y - candleH * 0.4, 7, candleH * 0.8)
        ctx.strokeRect(p.x - 3.5, p.y - candleH * 0.4, 7, candleH * 0.8)
        ctx.restore()
      })

      ctx.restore()

      // 5. Floating Shimmer Particles / Sea Mist
      ctx.save()
      for (let i = 0; i < 24; i++) {
        const px = ((i * 73 + frame * 0.4) % W)
        const py = H * 0.4 + Math.sin(i + frame * 0.02) * (H * 0.35)
        const size = 1.2 + Math.sin(i * 3 + frame * 0.05) * 0.8

        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 215, 0, 0.45)' : 'rgba(47, 191, 143, 0.3)'
        ctx.beginPath()
        ctx.arc(px, py, size, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()

      raf = requestAnimationFrame(draw)
    }

    resize()
    draw()

    const onResize = () => resize()
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        pointerEvents: 'none',
      }}
      aria-hidden="true"
    />
  )
}
