import createMDX from '@next/mdx'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))

/**
 * Load the repo-root .env.
 *
 * Next only reads .env files sitting in the app directory, but this monorepo
 * keeps a single .env at the root, shared with apps/server. Parsing it here
 * puts the values on process.env before the config object below is built.
 *
 * Deliberately does not overwrite variables that are already set, so a real
 * environment (CI, a container, `SITE_URL=... next build`) wins over the file.
 */
function loadRootEnv() {
  const path = resolve(here, '../../.env')
  let raw
  try {
    raw = readFileSync(path, 'utf8')
  } catch {
    return // no .env — rely on the ambient environment
  }

  // Split on CRLF as well as LF. A .env written on Windows leaves a trailing
  // carriage return, and in a JS regex `.` does not match \r — so a value
  // pattern ending in `$` would silently fail on every single line.
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    if (!match) continue // blank line or comment

    const key = match[1]
    let value = match[2].trim()

    // Strip matching surrounding quotes; otherwise drop a trailing inline
    // comment (a # inside quotes is part of the value, so only unquoted).
    const quoted =
      value.length > 1 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))

    if (quoted) {
      value = value.slice(1, -1)
    } else {
      value = value.replace(/\s+#.*$/, '').trim()
    }

    if (process.env[key] === undefined) process.env[key] = value
  }
}

loadRootEnv()

const API_ORIGIN = process.env.API_ORIGIN || 'http://localhost:4635'
const SITE_URL = process.env.SITE_URL || 'http://localhost:4630'
const NEXT_PUBLIC_ENAMAD_URL = process.env.NEXT_PUBLIC_ENAMAD_URL || 'https://trustseal.enamad.ir'
const NEXT_PUBLIC_ZIBAL_TRUST_URL = process.env.NEXT_PUBLIC_ZIBAL_TRUST_URL || 'https://zibal.ir/trust'
// The student panel lives in the academy portal, not here: every «پنل کاربری» link
// and the old /dashboard route lead there. No trailing slash.
const NEXT_PUBLIC_USER_PANEL_URL = (process.env.NEXT_PUBLIC_USER_PANEL_URL || 'https://panel.kiawosch.com').replace(/\/+$/, '')
// Where course and gathering posters live (lib/courses.js `erpUrl`). Read when the
// server boots, like the rewrites, so the container's runtime value is the one used.
// Google Analytics 4 measurement ID (G-XXXXXXXXXX), loaded through Partytown
// (components/GoogleAnalytics.jsx). Empty: GA is not loaded at all.
const NEXT_PUBLIC_GA_ID = process.env.NEXT_PUBLIC_GA_ID || ''
const ERP_ORIGIN = new URL(process.env.ERP_API_URL || 'http://localhost:4600/api').origin

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // pnpm keeps every package under the monorepo root node_modules, so tracing
  // and Turbopack must both resolve from there, not from this app folder.
  outputFileTracingRoot: resolve(here, "../.."),
  turbopack: { root: resolve(here, "../..") },

  // Hand the root-.env values to the bundler. Putting them on process.env above
  // is not sufficient on its own: Next replaces `process.env.X` in app code at
  // build time from its own view of the environment, so without this every read
  // would come back undefined and silently fall back to the defaults.
  // These are all non-secret config — nothing secret may be listed here, since
  // these are inlined wherever they are referenced.
  env: {
    API_ORIGIN,
    SITE_URL,
    NEXT_PUBLIC_ENAMAD_URL,
    NEXT_PUBLIC_ZIBAL_TRUST_URL,
    NEXT_PUBLIC_USER_PANEL_URL,
    NEXT_PUBLIC_GA_ID,
  },

  // The Express API (apps/server) still owns /api and the uploaded files under
  // /uploads. Proxy both through Next so the browser keeps using same-origin
  // relative URLs exactly as it did behind the old Vite dev proxy.
  // The user dashboard moved to the academy portal. Bookmarks, old SMS links and
  // anything still pointing at /dashboard land there. Temporary (307), so the
  // address can move again without browsers having cached the old target.
  // next/image resizes and re-encodes the ERP's posters (multi-megabyte PNGs) and
  // serves them from this origin, so a visitor never has to reach the ERP's host.
  images: {
    remotePatterns: [new URL(`${ERP_ORIGIN}/api/public/product-images/**`)],
    // A local ERP is a private address, which the optimizer refuses by default.
    dangerouslyAllowLocalIP: /^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(ERP_ORIGIN),
  },

  // The /api rewrite below buffers each request body and passes on only the first
  // 10 MB by default, silently cutting the rest. The admin's instructor and student
  // videos (POST /api/uploads/media) are larger, so allow the server's own limit,
  // VIDEO_MAX_BYTES in apps/server/src/routes/uploads.js.
  experimental: {
    proxyClientMaxBodySize: 150 * 1024 * 1024,
  },

  async redirects() {
    return [
      { source: '/dashboard', destination: NEXT_PUBLIC_USER_PANEL_URL, permanent: false },
      { source: '/dashboard/:path*', destination: NEXT_PUBLIC_USER_PANEL_URL, permanent: false },
    ]
  },

  // /p/<address> only redirects to the links page, now at /<address> (app/[slug]), which
  // carries its own noindex meta (its address is set in the panel, so it has no fixed
  // path to match here). /test and everything under it is a sandbox (app/(site)/test/layout.jsx).
  async headers() {
    const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
    const sandbox = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive, nosnippet, noimageindex' }]
    return [
      { source: '/p/:path*', headers: noindex },
      { source: '/test', headers: sandbox },
      { source: '/test/:path*', headers: sandbox },
    ]
  },

  async rewrites() {
    return [
      // Telegram channel buttons (login_url, the bot's /setdomain is kiawosch.com) open
      // /tg?p=…&b=…&id=…&hash=…; the CRM checks Telegram's signature, notes who tapped and
      // answers a redirect to the button's page. A rewrite, not a redirect, so the visitor
      // never sees the CRM's address: the query goes through unchanged and the CRM's
      // redirect comes back as is. Fixed here on purpose: it is not a setting.
      { source: '/tg', destination: 'https://api.crm.kiawosch.com/api/telegram/tap' },
      // A lead's own join link, kiawosch.com/tg/<token> (SMS or copied from the CRM's lead
      // page): the CRM opens the channel with that lead's invite.
      { source: '/tg/:token', destination: 'https://api.crm.kiawosch.com/tg/:token' },
      { source: '/api/:path*', destination: `${API_ORIGIN}/api/:path*` },
      { source: '/uploads/:path*', destination: `${API_ORIGIN}/uploads/:path*` },
    ]
  },
}

/**
 * Articles are MDX files under `src/content/articles/` — see `lib/articles.js`.
 * They are imported as modules, never routed to directly, so `pageExtensions`
 * is deliberately left alone: an .mdx file inside `src/app/` must not become a
 * page of its own.
 */
const withMDX = createMDX()

export default withMDX(nextConfig)
