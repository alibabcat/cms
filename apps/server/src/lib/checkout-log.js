import { prisma } from '../config.js'
import { getClientIp } from '../middleware/auth.js'

const cap = (v, n) => String(v ?? '').slice(0, n)
// Never stored: the order body carries the buyer's identity fields, which the
// order row already keeps; the log only needs to know which were filled.
const SENSITIVE = new Set(['nationalCode', 'birthDate', 'fatherName', 'address', 'customerEmail', 'customerName'])

export function redactBody(body) {
  if (!body || typeof body !== 'object') return body
  const out = {}
  for (const [k, v] of Object.entries(body)) out[k] = SENSITIVE.has(k) ? (String(v ?? '').trim() ? '<filled>' : '<empty>') : v
  return out
}

/** One line in the container log and one row in CheckoutError. Never throws. */
export async function logCheckoutError(req, { source = 'server', stage, status, message, detail, user, orderId }) {
  const row = {
    source,
    stage: cap(stage, 40),
    status: Number.isFinite(Number(status)) ? Number(status) : null,
    message: cap(message, 1000),
    detail: cap(typeof detail === 'string' ? detail : JSON.stringify(detail ?? {}), 8000),
    userId: user?.id ?? null,
    phone: user?.phone ? cap(user.phone, 20) : null,
    orderId: Number.isFinite(Number(orderId)) ? Number(orderId) : null,
    ip: cap(req ? getClientIp(req) : '', 64),
    userAgent: cap(req?.headers?.['user-agent'], 300),
    path: cap(req?.originalUrl, 300),
  }
  console.error('[checkout-error]', JSON.stringify(row))
  await prisma.checkoutError.create({ data: row }).catch((e) => console.error('checkout-error write failed', e.message))
}

/**
 * Express middleware: logs any 4xx/5xx answer of the route it guards, with the
 * message sent to the buyer and, for a 500, the error a handler left in
 * res.locals.error.
 */
export function logFailures(stage) {
  return (req, res, next) => {
    const json = res.json.bind(res)
    res.json = (body) => {
      if (res.statusCode >= 400) {
        const err = res.locals.error
        logCheckoutError(req, {
          stage,
          status: res.statusCode,
          message: body?.message || `HTTP ${res.statusCode}`,
          detail: { request: redactBody(req.body), response: body, error: err ? String(err.stack || err) : undefined },
          user: res.locals.user || (res.locals.userId ? { id: res.locals.userId } : null),
        })
      }
      return json(body)
    }
    next()
  }
}
