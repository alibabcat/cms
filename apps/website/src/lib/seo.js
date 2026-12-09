import 'server-only'

/**
 * Search indexing is on. A staging or beta server that must stay out of search
 * results sets SITE_NOINDEX=true in its environment: read when a page is served
 * (not inlined at build), so the same image can run in both places.
 * app/robots.js and the root layout's `robots` metadata both follow it; dropping
 * either one alone leaks pages or blocks them.
 */
export function indexingEnabled() {
  return process.env.SITE_NOINDEX !== 'true'
}

export const SITE_URL = (process.env.SITE_URL || 'http://localhost:4630').replace(/\/+$/, '')
