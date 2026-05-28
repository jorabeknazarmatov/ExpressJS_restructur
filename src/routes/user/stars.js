import { Router } from 'express'
import { tgApi } from '../../services/telegramService.js'
import { findPanelUser } from '../../services/userService.js'
import { TELEGRAM_BOT_TOKEN } from '../../config/index.js'

const router = Router()

router.post('/topup', async (req, res) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return res
      .status(503)
      .json({ message: 'Telegram bot is not configured (TELEGRAM_BOT_TOKEN).' })
  }
  const { amountStars, telegramId, username, walletAddress } = req.body || {}
  const stars = Math.floor(Number(amountStars))
  if (!Number.isFinite(stars) || stars < 1) {
    return res.status(400).json({ message: 'amountStars must be an integer >= 1' })
  }

  const userRow = await findPanelUser(username, telegramId, walletAddress)
  if (!userRow?.telegramId) {
    return res.status(400).json({
      message: 'Telegram user is required to top up Stars. Open app inside Telegram.',
    })
  }

  const payload = `stars-topup:${userRow.telegramId}:${stars}:${Date.now()}`
  const title = 'GiftedForge Stars Top-up'
  const description = `Top up ${stars} Stars in your GiftedForge account.`

  const link = await tgApi('createInvoiceLink', {
    title,
    description,
    payload,
    currency: 'XTR',
    provider_token: '',
    prices: [{ label: `${stars} Stars`, amount: stars }],
  })

  res.json({ ok: true, link, payload })
})

export default router
