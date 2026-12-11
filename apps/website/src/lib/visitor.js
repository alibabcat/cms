// This browser's anonymous analytics id, kept in localStorage. Sent with every event
// (lib/track.js) and with forms and orders (lib/attribution.js), so a person's page views
// and campaigns can be tied to the questionnaire, message or payment they lead to.

const VISITOR_KEY = 'kiawosch.visitorId'
let fallback = ''

export function visitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY)
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = (crypto.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '')
      localStorage.setItem(VISITOR_KEY, id)
    }
    return id
  } catch {
    // Storage blocked: a per-page id still counts this page's events once.
    fallback ||= `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
    return fallback
  }
}
