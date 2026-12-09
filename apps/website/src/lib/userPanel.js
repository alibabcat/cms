/**
 * The student panel: the academy portal, not a page of this site. Every «پنل کاربری»
 * link points here, and /dashboard redirects here (next.config.mjs).
 */
export const USER_PANEL_URL = process.env.NEXT_PUBLIC_USER_PANEL_URL || 'https://panel.kiawosch.com'

/**
 * The signed-in link to the panel: the server sends an SMS-code (checkout) session on
 * with a one-time SSO ticket, so there is no second sign-in. Same origin, so a plain href.
 */
export const USER_PANEL_ENTRY = '/api/auth/panel'
