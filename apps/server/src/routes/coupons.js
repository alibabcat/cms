import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'

const router = Router()

// Validate coupon (Public endpoint for checkout calculation)
router.post('/validate', async (req, res) => {
  const { code, amount } = req.body || {}
  if (!code || !String(code).trim()) {
    return res.status(400).json({ message: 'کد تخفیف را وارد کنید' })
  }

  const cleanCode = String(code).trim().toUpperCase()
  const coupon = await prisma.coupon.findUnique({ where: { code: cleanCode } })

  if (!coupon || !coupon.active) {
    return res.status(404).json({ message: 'کد تخفیف نامعتبر یا غیرفعال است' })
  }

  if (coupon.expiresAt && new Date(coupon.expiresAt) < new Date()) {
    return res.status(400).json({ message: 'مهلت استفاده از این کد تخفیف به پایان رسیده است' })
  }

  if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) {
    return res.status(400).json({ message: 'ظرفیت استفاده از این کد تخفیف تکمیل شده است' })
  }

  const totalAmount = Number(amount) || 0
  let discount = 0

  if (coupon.percent) {
    discount = Math.round((totalAmount * coupon.percent) / 100)
  } else if (coupon.amount) {
    discount = Math.min(coupon.amount, totalAmount)
  }

  const finalAmount = Math.max(0, totalAmount - discount)

  res.json({
    valid: true,
    code: coupon.code,
    discount,
    finalAmount,
    percent: coupon.percent,
    message: `کد تخفیف با موفقیت اعمال شد.`,
  })
})

// ---------- Admin CRUD ----------

// List all coupons
router.get('/admin/all', authRequired, allow('coupons'), async (req, res) => {
  const coupons = await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } })
  res.json(coupons)
})

// Create coupon
router.post('/', authRequired, allow('coupons'), async (req, res) => {
  const { code, percent, amount, maxUses, expiresAt, active } = req.body || {}
  if (!code || !String(code).trim()) {
    return res.status(400).json({ message: 'کد تخفیف الزامی است' })
  }

  const cleanCode = String(code).trim().toUpperCase()
  const exists = await prisma.coupon.findUnique({ where: { code: cleanCode } })
  if (exists) {
    return res.status(400).json({ message: 'این کد تخفیف از قبل وجود دارد' })
  }

  const coupon = await prisma.coupon.create({
    data: {
      code: cleanCode,
      percent: percent ? Number(percent) : null,
      amount: amount ? Number(amount) : null,
      maxUses: maxUses ? Number(maxUses) : null,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      active: active !== false,
    },
  })

  res.status(201).json(coupon)
})

// Update coupon
router.put('/:id', authRequired, allow('coupons'), async (req, res) => {
  const { code, percent, amount, maxUses, expiresAt, active } = req.body || {}
  try {
    const coupon = await prisma.coupon.update({
      where: { id: Number(req.params.id) },
      data: {
        code: code ? String(code).trim().toUpperCase() : undefined,
        percent: percent !== undefined ? (percent ? Number(percent) : null) : undefined,
        amount: amount !== undefined ? (amount ? Number(amount) : null) : undefined,
        maxUses: maxUses !== undefined ? (maxUses ? Number(maxUses) : null) : undefined,
        expiresAt: expiresAt !== undefined ? (expiresAt ? new Date(expiresAt) : null) : undefined,
        active: active !== undefined ? Boolean(active) : undefined,
      },
    })
    res.json(coupon)
  } catch {
    res.status(404).json({ message: 'کد تخفیف یافت نشد' })
  }
})

// Delete coupon
router.delete('/:id', authRequired, allow('coupons'), async (req, res) => {
  try {
    await prisma.coupon.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch {
    res.status(404).json({ message: 'کد تخفیف یافت نشد' })
  }
})

export default router
