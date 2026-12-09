import { prisma } from '../config.js'

/**
 * OTP delivery over ippanel (ippanel.com).
 *
 * Config is read from the Settings table first so the admin panel can change it
 * without a redeploy, falling back to environment variables. Keys:
 *   ippanelApiKey      IPPANEL_API_KEY       — panel API key
 *   ippanelSender      IPPANEL_SENDER        — the "from" number on the account
 *   ippanelPatternCode IPPANEL_PATTERN_CODE  — approved pattern containing the code variable
 *   ippanelPatternVar  IPPANEL_PATTERN_VAR   — variable name inside that pattern (default "code")
 *
 * With no API key configured the code is logged to the server console instead of
 * sent, which is what makes local development possible without a real account.
 */

const SEND_URL = 'https://edge.ippanel.com/v1/api/send'

async function setting(key) {
  const row = await prisma.setting.findUnique({ where: { key } }).catch(() => null)
  const v = row?.value?.trim()
  return v || ''
}

async function loadConfig() {
  const [apiKey, sender, patternCode, patternVar] = await Promise.all([
    setting('ippanelApiKey'),
    setting('ippanelSender'),
    setting('ippanelPatternCode'),
    setting('ippanelPatternVar'),
  ])
  return {
    apiKey: apiKey || process.env.IPPANEL_API_KEY || '',
    sender: sender || process.env.IPPANEL_SENDER || '',
    patternCode: patternCode || process.env.IPPANEL_PATTERN_CODE || '',
    patternVar: patternVar || process.env.IPPANEL_PATTERN_VAR || 'code',
  }
}

/**
 * Normalize an Iranian mobile to the local 09xxxxxxxxx form that ippanel expects
 * as a recipient. Mirrors the SSO's own folding of Persian/Arabic-Indic digits
 * so a number typed in Persian still reaches the gateway.
 */
export function normalizePhone(input) {
  if (!input) return ''
  const folded = String(input)
    .trim()
    .replace(/[۰-۹٠-٩]/g, (ch) => {
      const code = ch.charCodeAt(0)
      const base = code >= 0x06f0 ? 0x06f0 : 0x0660
      return String(code - base)
    })
  let d = folded.replace(/^\+/, '00').replace(/\D/g, '')
  if (!d) return ''
  if (d.startsWith('0098')) d = d.slice(4)
  else if (d.startsWith('98')) d = d.slice(2)
  else if (d.startsWith('0')) d = d.slice(1)
  return d ? `0${d}` : ''
}

export function isValidIranMobile(phone) {
  return /^09\d{9}$/.test(normalizePhone(phone))
}

/**
 * Send an OTP code. Resolves to { sent, provider, error } and never throws —
 * a gateway outage must not take down sign-in, so the caller decides what to
 * surface. `sent: false` means the code exists but no SMS left the building.
 */
export async function sendOtpSms(phone, code) {
  const recipient = normalizePhone(phone)
  const cfg = await loadConfig()

  if (!cfg.apiKey || !cfg.sender || !cfg.patternCode) {
    console.log(`[OTP] ippanel not configured — code for ${recipient} is: ${code}`)
    return { sent: false, provider: 'console', error: 'ippanel is not configured' }
  }

  try {
    const res = await fetch(SEND_URL, {
      method: 'POST',
      headers: {
        Authorization: cfg.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sending_type: 'pattern',
        from_number: cfg.sender,
        code: cfg.patternCode,
        recipients: [recipient],
        params: { [cfg.patternVar]: String(code) },
      }),
    })

    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.meta?.status === false) {
      const error = data?.meta?.message || data?.message || `ippanel responded ${res.status}`
      console.error('[OTP] ippanel send failed:', error)
      return { sent: false, provider: 'ippanel', error }
    }
    return { sent: true, provider: 'ippanel', messageId: data?.data?.message_id ?? null }
  } catch (e) {
    console.error('[OTP] ippanel request error:', e.message)
    return { sent: false, provider: 'ippanel', error: e.message }
  }
}

/**
 * Send a free-text SMS from the account's line (ippanel "webservice" sending,
 * as opposed to the OTP pattern above). Same endpoint and key; the body shape
 * is the one ippanel's own Node SDK uses for `sendWebservice`.
 *
 * Resolves to { sent, provider, error } and never throws. Without an API key or
 * sender the message is printed to the console instead — nothing leaves the
 * building in local dev.
 */
export async function sendTextSms(phone, message) {
  const local = normalizePhone(phone)
  if (!/^09\d{9}$/.test(local)) return { sent: false, provider: 'none', error: 'invalid mobile number' }
  const cfg = await loadConfig()

  if (!cfg.apiKey || !cfg.sender) {
    console.log(`[SMS] ippanel not configured — would send to ${local}:\n${message}`)
    return { sent: false, provider: 'console', error: 'ippanel is not configured' }
  }

  try {
    const res = await fetch(SEND_URL, {
      method: 'POST',
      headers: { Authorization: cfg.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sending_type: 'webservice',
        from_number: cfg.sender,
        message,
        params: { recipients: [`+98${local.slice(1)}`] },
      }),
      signal: AbortSignal.timeout(15000),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.meta?.status === false) {
      const error = data?.meta?.message || data?.message || `ippanel responded ${res.status}`
      console.error('[SMS] ippanel send failed:', error)
      return { sent: false, provider: 'ippanel', error }
    }
    return { sent: true, provider: 'ippanel', messageId: data?.data?.message_id ?? null }
  } catch (e) {
    console.error('[SMS] ippanel request error:', e.message)
    return { sent: false, provider: 'ippanel', error: e.message }
  }
}

/** True when a real gateway is configured (used to decide whether to leak the dev code). */
export async function smsConfigured() {
  const cfg = await loadConfig()
  return Boolean(cfg.apiKey && cfg.sender && cfg.patternCode)
}
