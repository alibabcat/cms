import { PrismaClient } from '@prisma/client'

export const prisma = new PrismaClient()

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is required. Set it in the root .env file.')
}
export const JWT_SECRET = process.env.JWT_SECRET
// API_PORT is the name the root .env uses; PORT stays as a fallback for
// platforms that inject it.
export const PORT = process.env.API_PORT || process.env.PORT || 4635
export const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:4630'
export const SERVER_URL = process.env.SERVER_URL || 'http://localhost:4635'

// Every domain the website is served on (kiawosch.com for the site, kiawosch.co for
// checkout and payment), each with its own session cookie. Sign-in and the hand-off
// between them (routes/handoff.js) only ever send a browser to one of these.
// SITE_ORIGINS, comma-separated, replaces the two production domains; CLIENT_URL is
// always one of them.
const siteOrigin = (url) => {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}
export const SITE_ORIGINS = [
  ...new Set(
    [CLIENT_URL, ...(process.env.SITE_ORIGINS ? process.env.SITE_ORIGINS.split(',') : ['https://kiawosch.com', 'https://kiawosch.co'])]
      .map((s) => siteOrigin(s.trim()))
      .filter(Boolean),
  ),
]

// --- KiaWosch SSO (master account directory) ---
// Students sign in on the SSO (routes/sso.js, configured by the SSO_ISSUER /
// SSO_CLIENT_* variables read in services/oidc.js). The provisioning key below
// is what lets a new number register there (see services/sso.js).
export const SSO_BASE_URL = process.env.SSO_BASE_URL || 'http://localhost:4400'
export const SSO_PROVISIONING_API_KEY = process.env.SSO_PROVISIONING_API_KEY || ''

// --- Panel administrator ---
// The /admin panel signs in with these, not with an OTP on a phone. They are
// the source of truth: the matching User row only exists to carry the id the
// session token is issued against, and is created on the first successful
// sign-in. Change the password here and the old one stops working immediately.
// Leave ADMIN_PASSWORD empty to disable password sign-in altogether — in production.
// Local development (NODE_ENV unset; the Docker image sets production) falls back to
// admin / admin so the panel can be opened without one.
export const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin'
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'admin')

// Stable key for the admin's User row. It is not an address anyone mails; the
// schema has no username column, and email is the only unique field free to
// hold one, so the panel admin is looked up by this.
export const ADMIN_ACCOUNT_EMAIL = 'admin@kiavosh.local'

// --- Zibal payment ---
// Merchant is overridable from the Settings table, but defaults to this value.
export const ZIBAL_MERCHANT = process.env.ZIBAL_MERCHANT || 'zibal'

// --- KiaWosch CRM lead forwarding (optional) ---
// If either value is missing, lead forwarding is skipped silently so the
// local contact form still works.
export const CRM_INBOUND_URL = process.env.CRM_INBOUND_URL || ''
export const CRM_API_KEY = process.env.CRM_API_KEY || ''

// --- Academy portal (panel-api) reads ---
// Shared secret the portal's API sends to read a student's purchases from
// /api/service. Must match CMS_SERVICE_TOKEN on panel-api. Left empty, those
// routes answer 503 and nothing else is affected.
export const CMS_SERVICE_TOKEN = process.env.CMS_SERVICE_TOKEN || ''
