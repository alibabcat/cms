import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'
import { withIdentity } from '../lib/sso-account.js'

const router = Router()

// --- User endpoints ---

// List own tickets
router.get('/my', authRequired, async (req, res) => {
  const tickets = await prisma.ticket.findMany({
    where: { userId: req.user.id },
    include: { replies: { orderBy: { createdAt: 'asc' } } },
    orderBy: { createdAt: 'desc' },
  })
  res.json(tickets)
})

// Create a ticket
router.post('/', authRequired, async (req, res) => {
  const { subject, message } = req.body || {}
  if (!subject || !message) {
    return res.status(400).json({ message: 'موضوع و متن تیکت الزامی است' })
  }
  const ticket = await prisma.ticket.create({
    data: {
      userId: req.user.id,
      subject: String(subject).slice(0, 200),
      message: String(message).slice(0, 5000),
    },
    include: { replies: true },
  })
  res.status(201).json(ticket)
})

// Reply to own ticket (user side)
router.post('/:id/reply', authRequired, async (req, res) => {
  const { message } = req.body || {}
  if (!message) return res.status(400).json({ message: 'متن پاسخ الزامی است' })

  const ticket = await prisma.ticket.findUnique({ where: { id: Number(req.params.id) } })
  if (!ticket || ticket.userId !== req.user.id) {
    return res.status(404).json({ message: 'تیکت یافت نشد' })
  }
  if (ticket.status === 'CLOSED') {
    return res.status(400).json({ message: 'این تیکت بسته شده است' })
  }

  const reply = await prisma.ticketReply.create({
    data: {
      ticketId: ticket.id,
      fromAdmin: false,
      authorName: req.user.name || 'کاربر',
      message: String(message).slice(0, 5000),
    },
  })

  // Reopen if was answered
  await prisma.ticket.update({
    where: { id: ticket.id },
    data: { status: 'OPEN' },
  })

  res.status(201).json(reply)
})

// --- Admin endpoints ---

// List all tickets (admin)
router.get('/admin/all', authRequired, adminOnly, async (req, res) => {
  const { status } = req.query
  const tickets = await prisma.ticket.findMany({
    where: status ? { status } : {},
    include: {
      replies: { orderBy: { createdAt: 'asc' } },
      user: { select: { id: true, ssoId: true, role: true } },
    },
    orderBy: { createdAt: 'desc' },
  })
  // Who wrote each ticket, asked live (lib/sso-account.js): once per person.
  const people = new Map()
  for (const t of tickets) if (t.user && !people.has(t.user.id)) people.set(t.user.id, withIdentity(t.user))
  const resolved = new Map(await Promise.all([...people].map(async ([id, p]) => [id, await p])))
  res.json(tickets.map((t) => {
    const u = t.user && resolved.get(t.user.id)
    return { ...t, user: u ? { id: u.id, name: u.name, phone: u.phone, email: u.email } : null }
  }))
})

// Admin reply to a ticket
router.post('/:id/admin-reply', authRequired, adminOnly, async (req, res) => {
  const { message } = req.body || {}
  if (!message) return res.status(400).json({ message: 'متن پاسخ الزامی است' })

  const ticket = await prisma.ticket.findUnique({ where: { id: Number(req.params.id) } })
  if (!ticket) return res.status(404).json({ message: 'تیکت یافت نشد' })

  const reply = await prisma.ticketReply.create({
    data: {
      ticketId: ticket.id,
      fromAdmin: true,
      authorName: req.user.name || 'پشتیبانی',
      message: String(message).slice(0, 5000),
    },
  })

  await prisma.ticket.update({
    where: { id: ticket.id },
    data: { status: 'ANSWERED', escalated: false },
  })

  // Create a notification for the user
  await prisma.notification.create({
    data: {
      userId: ticket.userId,
      title: `پاسخ به تیکت: ${ticket.subject}`,
      message: 'پاسخ جدید به تیکت شما ثبت شد. برای مشاهده وارد پنل دانشجویی شوید.',
      category: 'ticket_reply',
    },
  }).catch(() => {})

  res.status(201).json(reply)
})

// Escalate a ticket (admin)
router.put('/:id/escalate', authRequired, adminOnly, async (req, res) => {
  const ticket = await prisma.ticket.findUnique({ where: { id: Number(req.params.id) } })
  if (!ticket) return res.status(404).json({ message: 'تیکت یافت نشد' })

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: { escalated: true, status: 'ESCALATED' },
  })
  res.json(updated)
})

// Close a ticket (admin)
router.put('/:id/close', authRequired, adminOnly, async (req, res) => {
  const ticket = await prisma.ticket.findUnique({ where: { id: Number(req.params.id) } })
  if (!ticket) return res.status(404).json({ message: 'تیکت یافت نشد' })

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: { status: 'CLOSED' },
  })
  res.json(updated)
})

export default router
