// Zibal payment gateway service
// Docs: https://docs.zibal.ir
// merchant "zibal" is the sandbox merchant for testing.

const ZIBAL_BASE = 'https://gateway.zibal.ir'

export async function requestPayment({ merchant, amount, callbackUrl, description, orderId, mobile }) {
  const res = await fetch(`${ZIBAL_BASE}/v1/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      merchant,
      amount, // Rials
      callbackUrl,
      description,
      orderId: String(orderId),
      mobile: mobile || undefined,
    }),
    // Unanswered, the buyer's checkout would wait forever.
    signal: AbortSignal.timeout(20000),
  })
  return res.json() // { trackId, result, message }
}

export function payUrl(trackId) {
  return `${ZIBAL_BASE}/start/${trackId}`
}

export async function verifyPayment({ merchant, trackId }) {
  const res = await fetch(`${ZIBAL_BASE}/v1/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ merchant, trackId: Number(trackId) }),
    signal: AbortSignal.timeout(20000),
  })
  return res.json()
  // result: 100 => verified, 201 => already verified
  // status: 1 => paid & verified
}
