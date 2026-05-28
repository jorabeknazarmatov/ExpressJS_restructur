import { Router } from 'express'
import AdminTransaction from '../../models/AdminTransaction.js'
import { findPanelUser } from '../../services/userService.js'
import { STARS_PER_TON_NUM } from '../../config/index.js'

const router = Router()

router.post('/', async (req, res) => {
  const { direction, amount, telegramId, username, walletAddress } = req.body || {}
  const userRow = await findPanelUser(username, telegramId, walletAddress)
  if (!userRow) {
    return res.status(400).json({
      message:
        'User not found. Open the app from Telegram or connect a wallet and sync your session.',
    })
  }

  const amt = Number(amount)
  if (!Number.isFinite(amt) || amt <= 0) {
    return res.status(400).json({ message: 'Invalid amount' })
  }

  if (direction === 'ton_to_stars') {
    return res.status(501).json({
      message: 'TON → Stars needs an on-chain deposit proof. Use Stars → TON for now.',
    })
  }

  if (direction !== 'stars_to_ton') {
    return res.status(400).json({ message: 'Invalid swap direction' })
  }

  const starsToSpend = Math.floor(amt)
  const current = Number(userRow.stars) || 0
  if (current < starsToSpend) {
    return res.status(400).json({ message: 'Insufficient Stars balance' })
  }

  userRow.stars = current - starsToSpend
  await userRow.save()

  const tonOut = starsToSpend / STARS_PER_TON_NUM
  await AdminTransaction.create({
    icon: '/import.svg',
    name: 'Swap • Stars → TON (quoted)',
    type: 'Swap',
    fromUser: userRow.name || userRow.username || 'User',
    toUser: userRow.name || userRow.username || 'User',
    amount: `${starsToSpend} Stars`,
    feeLabel: `Quote ≈ ${tonOut.toFixed(5)} TON @ ${STARS_PER_TON_NUM} ★ / TON`,
  })

  return res.json({
    ok: true,
    stars: userRow.stars,
    tonOut,
    message: `Swapped ${starsToSpend} Stars. New balance: ${userRow.stars}.`,
  })
})

export default router
