import { Router } from 'express'
import AdminTransaction from '../../models/AdminTransaction.js'
import { minutesAgoLabel } from '../../utils/formatters.js'
import { findPanelUser, listingHandlesForUser } from '../../services/userService.js'

const router = Router()

router.get('/', async (req, res) => {
  const {
    username = '',
    telegramId = '',
    walletAddress = '',
    perspective = 'all',
  } = req.query
  const userRow = await findPanelUser(username, telegramId, walletAddress)
  const handles = listingHandlesForUser(userRow, username)
  const identities = new Set(handles)
  if (userRow?.name) identities.add(String(userRow.name))
  if (userRow?.username) identities.add(String(userRow.username))
  const idList = [...identities].filter(Boolean)

  if (!idList.length) return res.json([])

  const query = { name: /^Offer •/i }
  if (perspective === 'sent') {
    query.fromUser = { $in: idList }
  } else if (perspective === 'received') {
    query.toUser = { $in: idList }
  } else {
    query.$or = [{ fromUser: { $in: idList } }, { toUser: { $in: idList } }]
  }

  const rows = await AdminTransaction.find(query).sort({ createdAt: -1 }).limit(200)
  res.json(
    rows.map((row) => {
      const title = String(row.name || '').replace(/^Offer\s*•\s*/i, '') || 'NFT'
      const mineSent = idList.includes(String(row.fromUser))
      return {
        id: String(row._id),
        title,
        assetId: row.assetId ? String(row.assetId) : undefined,
        amount: row.amount,
        timeLabel: minutesAgoLabel(row.createdAt),
        fromUser: row.fromUser,
        toUser: row.toUser,
        direction: mineSent ? 'sent' : 'received',
        status: row.status || 'Pending',
      }
    }),
  )
})

router.post('/:id/accept', async (req, res) => {
  const tx = await AdminTransaction.findById(req.params.id)
  if (!tx) return res.status(404).json({ message: 'Offer not found' })
  tx.status = 'Accepted'
  await tx.save()
  res.json({ ok: true, message: 'Offer accepted' })
})

router.post('/:id/decline', async (req, res) => {
  const tx = await AdminTransaction.findById(req.params.id)
  if (!tx) return res.status(404).json({ message: 'Offer not found' })
  tx.status = 'Rejected'
  await tx.save()
  res.json({ ok: true, message: 'Offer declined' })
})

router.post('/:id/cancel', async (req, res) => {
  const tx = await AdminTransaction.findById(req.params.id)
  if (!tx) return res.status(404).json({ message: 'Offer not found' })
  tx.status = 'Cancelled'
  await tx.save()
  res.json({ ok: true, message: 'Offer cancelled' })
})

export default router
