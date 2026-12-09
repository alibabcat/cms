/**
 * Client for trade.kiawosch.com's internal KYC-pull endpoint
 * (E:\Project\WSH.js apps/api/src/routes/internal.ts, GET /api/internal/kyc/:phone).
 *
 * Unlike sso.js, this integration is NOT fatal to anything: it only prefills
 * the checkout form as a convenience when the same phone number already has
 * KYC data on the trade platform. Any failure (unreachable, timeout, 404,
 * not configured) just means "nothing to prefill" — the checkout flow never
 * blocks on it.
 *
 * Auth is the shared `X-API-Key` header (CMS_API_KEY on the trade side).
 */

const BASE_URL = (process.env.TRADE_BASE_URL || 'http://localhost:3300').replace(/\/+$/, '')
const API_KEY = process.env.TRADE_API_KEY || ''
const TIMEOUT_MS = Number(process.env.TRADE_TIMEOUT_MS || 5000)

/**
 * Look up KYC profile fields for a phone number on the trade platform.
 * Returns { nationalCode, birthDate, fatherName, city, address } or null if
 * not configured, not found, or the call failed for any reason.
 */
export async function lookupTradeProfile(phone) {
  if (!API_KEY || !phone) return null
  try {
    const res = await fetch(`${BASE_URL}/api/internal/kyc/${encodeURIComponent(phone)}`, {
      headers: { 'X-API-Key': API_KEY },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) return null
    return await res.json().catch(() => null)
  } catch (e) {
    console.error(`[tradeProfile] lookup failed for ${BASE_URL}: ${e.message}`)
    return null
  }
}
