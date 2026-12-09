import { Router } from 'express'
import { prisma } from '../config.js'
import { getEventById, isRegistrationClosed, isSoldOut } from '../lib/catalogue.js'
import { seatCounts } from '../lib/seats.js'
import { checkNewcomer } from '../lib/newcomers.js'
import { authRequired } from '../middleware/auth.js'

const router = Router()

/**
 * Live open/full state for one gathering. The event page itself is static (the
 * catalogue is a JSON file), so this is the only dynamic piece it fetches.
 *
 * Deliberately carries no numbers: the site only ever says «ظرفیت محدود», and
 * capacity or seats-left in this public response would give the real figure
 * away to anyone opening the network tab.
 */
router.get('/:id/availability', async (req, res) => {
  const event = await getEventById(req.params.id)
  if (!event || !event.published) return res.status(404).json({ message: 'دورهمی یافت نشد' })

  const closed = isRegistrationClosed(event)
  let taken
  try {
    ;({ taken } = await seatCounts(prisma, event.key))
  } catch (err) {
    // Express 4 does not catch a rejected async handler — it would take the
    // whole process down. The page falls back to the static soldOut flag.
    console.error('availability lookup failed', err)
    return res.status(503).json({ message: 'اطلاعات ظرفیت در دسترس نیست' })
  }
  const remaining = event.capacity == null ? null : Math.max(0, event.capacity - taken)

  res.set('Cache-Control', 'no-store')
  res.json({
    closed,
    soldOut: isSoldOut(event) || remaining === 0,
  })
})

/**
 * May the signed-in user register for this gathering? Checkout asks right after
 * the phone is proven, so a student hears "this one isn't for you" before
 * typing a whole form. POST /orders runs the same check — this is the courtesy,
 * that is the rule.
 */
router.get('/:id/eligibility', authRequired, async (req, res) => {
  const event = await getEventById(req.params.id)
  if (!event || !event.published) return res.status(404).json({ message: 'دورهمی یافت نشد' })
  try {
    const verdict = await checkNewcomer(event, req.user.phone)
    if (verdict.ok) return res.json({ eligible: true })
    return res.status(verdict.status).json({ eligible: false, isStudent: !!verdict.isStudent, message: verdict.message })
  } catch (err) {
    console.error('eligibility check failed', err)
    return res.status(500).json({ message: 'خطا در بررسی ثبت‌نام' })
  }
})

export default router
