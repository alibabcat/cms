---
name: 3d-landing-website
description: Build or change a 3D / WebGL landing page or hero section on the @kiawosch/website (Next.js 16, plain JS, Persian RTL) — three.js or React Three Fiber scenes, scroll-driven camera moves, 3D models (GLB), particle or shader backgrounds. Use whenever the user asks for a "3D landing", "3D hero", "WebGL", "three.js", "R3F", an interactive 3D scene, or a scroll-animated 3D section on the site.
---

# 3D landing pages on @kiawosch/website

The site is Next.js 16 App Router in **plain JS** (`.jsx`, no TypeScript), Persian
and **RTL**, Tailwind 4, dark theme by default (`<html data-theme>`), and the
`motion` package (`motion/react`) for 2D animation. Pages live in
`apps/website/src/app/(site)/`, home sections in `src/components/home/`.
Existing canvas work to read first for conventions: `PsychologyFlowBackground.jsx`,
`WaveChartBackground.jsx`, `ChartAnimation.jsx`, `Reveal.jsx`.

## 1. Pick the stack

| Need | Use |
| --- | --- |
| One decorative background (particles, noise field, gradient mesh) | Plain `three` in a single client component, or a 2D canvas like `PsychologyFlowBackground.jsx` if it doesn't need depth |
| A real scene: models, lights, interaction, several objects | `three` + `@react-three/fiber` + `@react-three/drei` |
| Scroll-linked camera / object motion | `useScroll` from `motion/react` (already installed) feeding the scene; don't add GSAP/Lenis unless asked |

Install into the website package only, through the normal registry config
(the local proxy is already configured — never pass `--registry`):

```bash
pnpm --filter @kiawosch/website add three @react-three/fiber @react-three/drei
```

R3F v9+ is the line that supports React 19; check the resolved versions after install.
Before committing, grep `pnpm-lock.yaml` for `localhost`: the proxy can write
`tarball: http://localhost:3859/...` into a resolution, which breaks the Dokploy
build (`ERR_PNPM_TARBALL_URL_MISMATCH`). Strip the `, tarball: …` part.

## 2. Structure

```
src/components/landing3d/
  Scene3D.jsx          'use client' — <Canvas> + scene graph
  Scene3DLazy.jsx      'use client' — next/dynamic(() => import('./Scene3D'), { ssr: false }) + poster fallback
  useInView.js         pause rendering when off-screen
public/assets/3d/      .glb models, .ktx2/.webp textures, poster.webp
```

Rules:

- **Never render WebGL on the server.** Load the canvas with
  `next/dynamic(..., { ssr: false })` from a client component (Next 16 does not
  allow `ssr: false` inside a Server Component file).
- **The page stays a Server Component.** All headline/CTA text is real HTML
  layered over the canvas (`absolute inset-0 -z-10` on the canvas wrapper),
  so it is indexed, accessible and is the LCP element — not the canvas.
- **No Persian text inside WebGL.** drei `<Text>`/troika and texture text do
  not shape Arabic-script letters correctly. Use HTML (drei `<Html>` if it must
  track a 3D point) with `dir="rtl"` and the site font (`var(--font-vazirmatn)`).
- **RTL:** anything that moves horizontally with reading direction (a camera
  pan "forward", an arrow, a carousel) must go right-to-left. Vertical and depth
  motion need no mirroring.
- **Theme colours come from CSS variables** (`--green`, `--bg`, `--text`, …
  defined in `globals.css`). Read them with
  `getComputedStyle(document.documentElement).getPropertyValue('--green')` and
  re-read on `data-theme` change (MutationObserver on `<html>`), so light mode
  works. Don't hard-code hex values that duplicate the palette.

## 3. Assets (the production host is in Iran)

- **Self-host everything** under `public/assets/3d/`. No CDN URLs: no
  unpkg/jsdelivr decoders, no drei `<Environment preset=…>` (it fetches HDRIs
  from a CDN) — download the `.hdr` and pass `files="/assets/3d/…"`.
- Draco/meshopt/KTX2 decoders: copy them into `public/` and point the loaders
  at the local path (`useGLTF(url, '/assets/3d/draco/')`).
- Compress models before committing: `npx @gltf-transform/cli optimize in.glb out.glb --texture-compress webp`.
  Target < 1.5 MB per model, textures ≤ 2048 px.
- Ship a `poster.webp` of the scene's first frame; it is the fallback and the
  placeholder while the chunk loads.

## 4. Performance budget (mobile first)

- `<Canvas dpr={[1, 1.75]} gl={{ antialias: false, powerPreference: 'high-performance' }}>`.
- `frameloop="demand"` for static/interactive scenes (call `invalidate()`
  on change); `"always"` only for continuous animation, and then **pause when
  off-screen** (IntersectionObserver → `frameloop="never"`) and when
  `document.hidden`.
- `prefers-reduced-motion` (`useReducedMotion` from `motion/react`): render one
  still frame or show the poster; no auto-rotation, no scroll-scrubbed camera.
- No WebGL (`!window.WebGLRenderingContext` or context creation fails) or a
  low-end device (`navigator.hardwareConcurrency <= 4` and small screen): show
  the poster image.
- Dispose geometries/materials/textures you create imperatively on unmount
  (R3F disposes what it declares).
- Keep the 3D chunk out of the main bundle — it must only load on the page that
  uses it. Check with `next build` output.

## 5. No-JS and accessibility

- The root layout's `<noscript>` reveals `[data-reveal]` content; overlay text
  must be visible without JS. The poster `<img>` is the no-JS view of the scene.
- The canvas wrapper is decorative: `aria-hidden="true"`, and it must not trap
  scroll or focus on touch devices (no `OrbitControls` zoom on mobile;
  `touch-action: pan-y` so the page still scrolls).

## 6. Gotchas found building `/test` (the پاندولیسم landing)

The working reference is `src/components/landing3d/` (`PendulumScene.jsx`,
`PendulumLanding.jsx`, `landing.module.css`) and `src/app/(site)/test/page.jsx`.

- **The site defaults to the light theme** (`public/theme-bootstrap.js`), so
  design and check light first, then dark.
- **Bloom on a light background:** set `luminanceThreshold={1}` and make only
  the parts that should glow brighter than 1.0 (`new THREE.Color(hex).multiplyScalar(2–4)`
  with `toneMapped={false}`). Otherwise the near-white page blooms. Use a
  solid `<color attach="background">` from `--bg`, because postprocessing
  drops canvas transparency.
- **drei `<Trail>` inside a rotated or moved parent** seeds its history from the
  target's *local* position and draws a stray line at first. Give it a `target`
  ref to an `<object3D>` at the scene root that you move to the world position.
- **drei `<Html>` creates React roots** and logs "synchronously unmount a root"
  errors in dev. For small Latin-digit labels, draw to a `CanvasTexture` on a
  `<sprite>` instead.
- **drei `<Text>` / troika fetch a font from a CDN.** Don't use them.
- **Tailwind variants don't apply to CSS-module classes, and unlayered module
  rules beat Tailwind utilities.** So `max-md:hidden` loses to a module's
  `display: grid`. Put responsive rules for module classes in the module.
- **`RevealGroup` wraps each child in a `div`.** Don't use it as a `ul`; use
  `role="list"` / `role="listitem"`.
- **`ContactShadows` with `frames={Infinity}` re-renders the scene's depth every
  frame.** Keep its `scale` small and `resolution` ≤ 256.
- **Headless screenshots** work with the repo's Playwright and system Chrome:
  `chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })`.
  Set the theme with `localStorage.setItem('theme-choice', 'dark'|'light')` in an
  init script. The software renderer sometimes shows a blank frame under load,
  so re-shoot before chasing it.

## 7. Verify before handing back

1. `pnpm --filter @kiawosch/website dev` (port 4630) and open the page.
2. Check: text readable over the scene in both themes, RTL direction of any
   horizontal motion, reduced-motion path (DevTools → Rendering → emulate),
   mobile viewport, WebGL disabled (poster shows), no console errors, no
   network requests to external hosts.
3. `pnpm --filter @kiawosch/website build` passes and the 3D code is in its
   own chunk.
4. If modules were added, run `pnpm codemap` from the repo root.
