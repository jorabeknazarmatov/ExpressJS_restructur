import { Router } from 'express'
import AdminStaff from '../../models/AdminStaff.js'
import AdminUser from '../../models/AdminUser.js'
import { toAdminStaff } from '../../utils/formatters.js'
import { sanitizeUsername, getProtectedOwnerTelegramIds } from '../../utils/sanitize.js'

const router = Router()

router.get('/', async (_req, res) => {
  const rows = await AdminStaff.find({}).sort({ createdAt: -1 })
  res.json(rows.map(toAdminStaff))
})

router.post('/', async (req, res) => {
  const { name, email, username, roles, telegramId: telegramIdRaw } = req.body
  if (!name?.trim() || !email?.trim()) {
    return res.status(400).json({ message: 'name and email are required' })
  }
  const tgFromBody = Number(telegramIdRaw)
  const hasTgFromBody = Number.isFinite(tgFromBody) && tgFromBody > 0
  let normalizedUsername = username?.trim() ? sanitizeUsername(username) : ''
  if (!normalizedUsername && hasTgFromBody) normalizedUsername = `@user${tgFromBody}`
  if (!normalizedUsername) {
    return res.status(400).json({ message: 'username or telegramId is required' })
  }

  let linkedTelegramId = hasTgFromBody ? tgFromBody : undefined
  const linkedUser = await AdminUser.findOne({
    $or: [
      { username: normalizedUsername },
      ...(linkedTelegramId ? [{ telegramId: linkedTelegramId }] : []),
    ],
  }).lean()
  if (linkedUser?.telegramId && Number.isFinite(Number(linkedUser.telegramId))) {
    linkedTelegramId = Number(linkedUser.telegramId)
  }
  if (!normalizedUsername && linkedUser?.username) {
    normalizedUsername = sanitizeUsername(linkedUser.username)
  }

  const doc = await AdminStaff.create({
    name: name.trim(),
    email: email.trim(),
    username: normalizedUsername,
    telegramId: linkedTelegramId,
    roles: Array.isArray(roles) && roles.length ? roles : ['support'],
  })
  res.status(201).json(toAdminStaff(doc))
})

router.delete('/:id', async (req, res) => {
  const doc = await AdminStaff.findById(req.params.id)
  if (!doc) return res.status(404).json({ message: 'Admin record not found' })

  const protectedIds = new Set(getProtectedOwnerTelegramIds())
  const docTg = Number(doc.telegramId)
  if (protectedIds.has(docTg)) {
    const ownersLeft = await AdminStaff.countDocuments({ roles: 'owner' })
    if (ownersLeft <= 1) {
      return res.status(403).json({
        message: 'Cannot remove the last main owner. Add another owner first.',
      })
    }
  }

  await AdminStaff.findByIdAndDelete(req.params.id)
  return res.json({ ok: true })
})

export default router
