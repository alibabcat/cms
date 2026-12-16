import { normalizePhone } from '../services/ippanel.js'
import { lookupSsoAccount, renameSsoAccount, ssoConfigured } from '../services/sso.js'
import { readProfile, PROFILE_FIELDS } from '../services/panel.js'
import { isPanelRole } from './roles.js'

const BLANK_PROFILE = Object.fromEntries(PROFILE_FIELDS.map((f) => [f, '']))

/**
 * Who a local user row is, asked live on every call: name, phone and email from
 * the SSO, the profile details (national code, address, …) from the portal. This
 * site keeps no copy of them, so a number changed in the panel is the number here
 * on the next request. The local row is only an id for orders to point at, its
 * `ssoId` and its `role`; its old identity columns are never read or written.
 *
 * The site admin (password sign-in, no SSO account) keeps its own row as it is.
 * The SSO unreachable or unconfigured: the identity is blank and `phoneVerified`
 * false, so checkout refuses rather than guessing.
 */
export async function withIdentity(row) {
  if (!row || row.isApiToken) return row
  // A panel account (admin or staff) has no SSO identity; its row is its identity.
  if (isPanelRole(row.role) && !row.ssoId) return { ...row, phoneVerified: false }

  const identity = { id: row.id, ssoId: row.ssoId, role: row.role, permissions: row.permissions || [], createdAt: row.createdAt, name:'', phone: null, email: null, phoneVerified: false, ...BLANK_PROFILE }
  if (!row.ssoId || !ssoConfigured()) return identity

  const [account, profile] = await Promise.all([
    lookupSsoAccount({ sub: row.ssoId }).catch((e) => {
      console.warn('[sso] identity unavailable:', e.message)
      return null
    }),
    readProfile(row.ssoId),
  ])
  if (!account) return identity

  const phone = normalizePhone(account.phoneNumber) || null
  return {
    ...identity,
    ...(profile || {}),
    name: String(account.name || '').trim(),
    phone,
    // A synthetic placeholder address is not a real email.
    email: account.email && !account.email.endsWith('.sso.local') ? account.email : null,
    // Local development (NODE_ENV unset; the Docker image sets production): any number counts.
    phoneVerified: Boolean(phone) && (account.phoneNumberVerified === true || process.env.NODE_ENV !== 'production'),
  }
}

/** Copy a name typed at checkout to the SSO account. Best effort. */
export async function syncSsoName(ssoId, name) {
  if (!ssoId || !name?.trim() || !ssoConfigured()) return
  await renameSsoAccount(ssoId, name.trim()).catch((e) => console.warn('[sso] name not updated:', e.message))
}
