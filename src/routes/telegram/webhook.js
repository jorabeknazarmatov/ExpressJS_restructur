import { Router } from 'express'
import AdminUser from '../../models/AdminUser.js'
import AdminTransaction from '../../models/AdminTransaction.js'
import StarsPayment from '../../models/StarsPayment.js'
import {
  answerStarsPreCheckoutIfPresent,
  parseStarsTopupInvoicePayload,
  tgApi,
} from '../../services/telegramService.js'
import { ensureUserReferralCode } from '../../utils/referral.js'
import { TELEGRAM_WEBHOOK_SECRET, GIFTEDFORGE_FRONTEND_ORIGIN } from '../../config/index.js'

const router = Router()

router.post('/', async (req, res) => {
  if (TELEGRAM_WEBHOOK_SECRET) {
    const header = String(req.headers['x-telegram-bot-api-secret-token'] || '')
    if (header !== TELEGRAM_WEBHOOK_SECRET) return res.status(401).json({ ok: false })
  }

  const update = req.body || {}

  if (update.pre_checkout_query) {
    await answerStarsPreCheckoutIfPresent(update)
    return res.json({ ok: true })
  }

  const msg = update?.message || update?.edited_message

  if (msg?.text && !msg.successful_payment) {
    const chatId = msg.chat.id
    try {
      await tgApi('sendMessage', {
        chat_id: chatId,
        text: 'Welcome to GiftedForge! Tap the button below to open the app:',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: 'Open',
                web_app: { url: GIFTEDFORGE_FRONTEND_ORIGIN },
              },
            ],
          ],
        },
      })
    } catch (e) {
      console.error('[telegram-webhook] sendMessage failed', e?.message || e)
    }
    return res.json({ ok: true })
  }

  const sp = msg?.successful_payment
  if (!msg || !sp) return res.json({ ok: true })

  const telegramId = Number(msg?.from?.id)
  const totalAmount = Number(sp.total_amount)
  const currency = String(sp.currency || '').trim().toUpperCase()
  const telegramPaymentChargeId = String(sp.telegram_payment_charge_id || '').trim()
  const providerPaymentChargeId = String(sp.provider_payment_charge_id || '').trim()
  const payload = String(sp.invoice_payload || '').trim()

  if (!telegramPaymentChargeId || !Number.isFinite(telegramId) || telegramId <= 0)
    return res.json({ ok: true })
  if (currency !== 'XTR') return res.json({ ok: true })
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) return res.json({ ok: true })

  const exists = await StarsPayment.findOne({ telegramPaymentChargeId })
  if (exists) return res.json({ ok: true })

  const parsedPayload = parseStarsTopupInvoicePayload(payload)
  if (!parsedPayload || parsedPayload.telegramId !== telegramId) return res.json({ ok: true })
  if (!parsedPayload.legacy && parsedPayload.stars !== totalAmount) return res.json({ ok: true })

  let user = await AdminUser.findOne({ telegramId })
  if (!user) {
    user = await AdminUser.create({
      telegramId,
      name: `Telegram ${telegramId}`,
      img: '/white-man.jpg',
      balanceLabel: '$0',
      stars: 0,
      status: 'Active',
    })
    await ensureUserReferralCode(user)
  }

  user.stars = (Number(user.stars) || 0) + totalAmount
  await Promise.all([
    user.save(),
    StarsPayment.create({
      telegramId,
      providerPaymentChargeId,
      telegramPaymentChargeId,
      currency,
      totalAmount,
      payload,
      rawUpdate: update,
    }),
    AdminTransaction.create({
      icon: '/star.svg',
      name: 'Stars top-up',
      type: 'Deposit',
      fromUser: user.username || user.name,
      toUser: 'GiftedForge',
      amount: `${totalAmount} Stars`,
      feeLabel: `Telegram Stars payment ${telegramPaymentChargeId.slice(0, 18)}...`,
    }),
  ])

  return res.json({ ok: true })
})

export default router
