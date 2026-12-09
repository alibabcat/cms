import { createHash, randomBytes } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'

/**
 * OIDC relying party for the KiaWosch SSO (better-auth's oauth-provider).
 * Authorization Code + PKCE, confidential client.
 *
 * A JavaScript port of academy.platform/panel/apps/panel-api/src/sso/oidc.ts,
 * itself a copy of the one in timmy-api-2, erp-api and crm-api. The projects
 * share no package, so the copies are kept alike by hand: change them together.
 *
 * Everything is read from the issuer's discovery document: better-auth mounts
 * its endpoints under `/api/auth`, so the issuer is e.g.
 * `https://sso.example.com/api/auth` and guessed paths would 404.
 */

export function oidcConfig() {
  const issuer = process.env.SSO_ISSUER?.replace(/\/$/, '')
  const clientId = process.env.SSO_CLIENT_ID
  const clientSecret = process.env.SSO_CLIENT_SECRET
  const redirectUri = process.env.SSO_REDIRECT_URI
  if (!issuer || !clientId || !clientSecret || !redirectUri) return null
  return {
    issuer,
    clientId,
    clientSecret,
    redirectUri,
    postLogoutRedirect: process.env.SSO_POST_LOGOUT_REDIRECT,
    scope: process.env.SSO_SCOPE || 'openid profile email',
  }
}

export const oidcConfigured = () => oidcConfig() !== null

let discovery = null

/**
 * The issuer's discovery document, fetched once. A failure is not cached: the SSO
 * may simply not be up yet, and caching the rejection would leave sign-in broken
 * until a restart.
 */
export function discover() {
  if (discovery) return discovery
  const cfg = oidcConfig()
  if (!cfg) return Promise.reject(new Error('SSO is not configured'))
  discovery = (async () => {
    const res = await fetch(`${cfg.issuer}/.well-known/openid-configuration`, {
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`SSO discovery returned ${res.status}`)
    return res.json()
  })().catch((err) => {
    discovery = null
    throw err
  })
  return discovery
}

let jwks = null
async function keySet() {
  if (!jwks) jwks = createRemoteJWKSet(new URL((await discover()).jwks_uri))
  return jwks
}

// --- PKCE ------------------------------------------------------------------

export const randomToken = () => randomBytes(32).toString('base64url')

export function pkce() {
  const verifier = randomBytes(32).toString('base64url')
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }
}

// --- Flow --------------------------------------------------------------------

/** `extra`: standard optional parameters such as `prompt`; empty values are skipped. */
export async function authorizeUrl(state, challenge, extra = {}) {
  const cfg = oidcConfig()
  const url = new URL((await discover()).authorization_endpoint)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', cfg.clientId)
  url.searchParams.set('redirect_uri', cfg.redirectUri)
  url.searchParams.set('scope', cfg.scope)
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  for (const [key, value] of Object.entries(extra)) if (value) url.searchParams.set(key, value)
  return url.toString()
}

export async function exchangeCode(code, verifier) {
  const cfg = oidcConfig()
  const { token_endpoint } = await discover()
  const res = await fetch(token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    // client_secret_post, which is how the client is registered on the SSO.
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: cfg.redirectUri,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  })
  const payload = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(payload.error_description || payload.error || `token endpoint returned ${res.status}`)
  return payload
}

/**
 * Verify an id_token: signature, issuer and audience. Everything downstream —
 * which local account this is — is decided from these claims, so an unverified
 * token would be an attacker-supplied JSON blob.
 */
export async function verifyIdToken(idToken) {
  const cfg = oidcConfig()
  const { issuer } = await discover()
  const { payload } = await jwtVerify(idToken, await keySet(), { issuer, audience: cfg.clientId })
  if (typeof payload.sub !== 'string') throw new Error('id_token has no subject')
  return payload
}

/**
 * RP-initiated logout URL, or null when central logout does not apply. Needs a
 * `sid` in the id_token, which the SSO adds only for clients registered with
 * end-session enabled; without it the SSO answers with an error page, so this
 * degrades to a local-only sign-out instead.
 */
export async function endSessionUrl(idToken) {
  const cfg = oidcConfig()
  if (!idToken || !cfg) return null
  let endpoint
  try {
    endpoint = (await discover()).end_session_endpoint
  } catch {
    return null
  }
  if (!endpoint) return null
  try {
    const claims = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString())
    if (!claims.sid) return null
  } catch {
    return null
  }
  const url = new URL(endpoint)
  url.searchParams.set('id_token_hint', idToken)
  url.searchParams.set('client_id', cfg.clientId)
  if (cfg.postLogoutRedirect) url.searchParams.set('post_logout_redirect_uri', cfg.postLogoutRedirect)
  return url.toString()
}
