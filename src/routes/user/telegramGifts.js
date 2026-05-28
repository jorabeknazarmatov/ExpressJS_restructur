import { Router } from 'express'
import { Buffer } from 'node:buffer'
import AdminUser from '../../models/AdminUser.js'
import AdminTransaction from '../../models/AdminTransaction.js'
import {
  tgApi,
  validateTelegramWebAppInitData,
  normalizeOwnedGiftForClient,
  normalizeAvailableGiftForClient,
} from '../../services/telegramService.js'
import { TELEGRAM_BOT_TOKEN } from '../../config/index.js'

const router = Router()

router.post('/list', async (req, res) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return res
      .status(503)
      .json({ message: 'Telegram bot is not configured (TELEGRAM_BOT_TOKEN).' })
  }
  const initData = String(req.body?.initData || '').trim()
  if (!initData) return res.status(400).json({ message: 'initData is required' })
  let telegramUserId
  try {
    ;({ telegramUserId } = validateTelegramWebAppInitData(initData, TELEGRAM_BOT_TOKEN))
  } catch (e) {
    return res.status(e.statusCode || 401).json({ message: e.message })
  }
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(String(req.body?.limit || '50'), 10) || 50),
  )
  const offsetRaw = req.body?.offset
  const offset = offsetRaw === undefined || offsetRaw === null ? '' : String(offsetRaw)
  const payload = { user_id: telegramUserId, limit }
  if (String(offset).length) payload.offset = String(offset)
  try {
    const result = await tgApi('getUserGifts', payload)
    res.json({
      total_count: result.total_count ?? 0,
      next_offset: result.next_offset || '',
      gifts: (result.gifts || []).map(normalizeOwnedGiftForClient),
    })
  } catch (e) {
    return res.status(e.statusCode || 502).json({ message: e.message || 'getUserGifts failed' })
  }
})

router.post('/available', async (req, res) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return res
      .status(503)
      .json({ message: 'Telegram bot is not configured (TELEGRAM_BOT_TOKEN).' })
  }
  const initData = String(req.body?.initData || '').trim()
  if (!initData) return res.status(400).json({ message: 'initData is required' })
  try {
    validateTelegramWebAppInitData(initData, TELEGRAM_BOT_TOKEN)
  } catch (e) {
    return res.status(e.statusCode || 401).json({ message: e.message })
  }
  try {
    const result = await tgApi('getAvailableGifts', {})
    res.json({
      gifts: (result.gifts || []).map(normalizeAvailableGiftForClient).filter(Boolean),
    })
  } catch (e) {
    return res
      .status(e.statusCode || 502)
      .json({ message: e.message || 'getAvailableGifts failed' })
  }
})

/** Proxies a gift sticker thumbnail/static file for the Mini App (never exposes the bot token in URLs). */
router.post('/sticker-preview', async (req, res) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return res
      .status(503)
      .json({ message: 'Telegram bot is not configured (TELEGRAM_BOT_TOKEN).' })
  }
  const initData = String(req.body?.initData || '').trim()
  const fileId = String(req.body?.fileId || '').trim()
  if (!initData) return res.status(400).json({ message: 'initData is required' })
  if (!fileId) return res.status(400).json({ message: 'fileId is required' })
  try {
    validateTelegramWebAppInitData(initData, TELEGRAM_BOT_TOKEN)
  } catch (e) {
    return res.status(e.statusCode || 401).json({ message: e.message })
  }
  let filePath
  try {
    const meta = await tgApi('getFile', { file_id: fileId })
    filePath = meta && typeof meta.file_path === 'string' ? meta.file_path.trim() : ''
  } catch (e) {
    return res.status(e.statusCode || 502).json({ message: e.message || 'getFile failed' })
  }
  if (!filePath || filePath.includes('..')) {
    return res.status(400).json({ message: 'Invalid file path from Telegram' })
  }
  const url = `https://api.telegram.org/file/bot${TELEGRAM_BOT_TOKEN}/${filePath}`
  let imgRes
  try {
    imgRes = await fetch(url)
  } catch (e) {
    return res.status(502).json({ message: e?.message || 'Failed to fetch sticker file' })
  }
  if (!imgRes.ok) {
    return res.status(502).json({ message: `Telegram file fetch failed (${imgRes.status})` })
  }
  const len = Number(imgRes.headers.get('content-length'))
  if (Number.isFinite(len) && len > 2_500_000) {
    return res.status(413).json({ message: 'Sticker file too large' })
  }
  const buf = Buffer.from(await imgRes.arrayBuffer())
  if (buf.length > 2_500_000) {
    return res.status(413).json({ message: 'Sticker file too large' })
  }
  const ct = imgRes.headers.get('content-type') || 'application/octet-stream'
  res.setHeader('Content-Type', ct)
  res.setHeader('Cache-Control', 'private, max-age=86400')
  res.send(buf)
})

router.post('/send', async (req, res) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return res
      .status(503)
      .json({ message: 'Telegram bot is not configured (TELEGRAM_BOT_TOKEN).' })
  }
  const initData = String(req.body?.initData || '').trim()
  const giftId = String(req.body?.giftId || '').trim()
  const recipientUserId = Number(req.body?.recipientUserId)
  const text = String(req.body?.text || '')
    .trim()
    .slice(0, 128)

  if (!initData) return res.status(400).json({ message: 'initData is required' })
  if (!giftId) return res.status(400).json({ message: 'giftId is required' })
  if (!Number.isFinite(recipientUserId) || recipientUserId <= 0) {
    return res
      .status(400)
      .json({ message: 'recipientUserId must be a positive Telegram user id' })
  }

  let telegramUserId
  try {
    ;({ telegramUserId } = validateTelegramWebAppInitData(initData, TELEGRAM_BOT_TOKEN))
  } catch (e) {
    return res.status(e.statusCode || 401).json({ message: e.message })
  }

  if (recipientUserId === telegramUserId) {
    return res.status(400).json({ message: 'Pick another recipient (not yourself).' })
  }

  let available
  try {
    available = await tgApi('getAvailableGifts', {})
  } catch (e) {
    return res
      .status(e.statusCode || 502)
      .json({ message: e.message || 'getAvailableGifts failed' })
  }
  const giftMeta = (available.gifts || []).find((x) => String(x?.id) === giftId)
  if (!giftMeta) {
    return res.status(400).json({ message: 'Unknown or unavailable gift id for this bot.' })
  }
  const priceStars = Math.max(0, Number(giftMeta.star_count) || 0)

  const actor = await AdminUser.findOne({ telegramId: telegramUserId })
  if (!actor) {
    return res.status(400).json({
      message: 'Open GiftedForge in Telegram once so your account exists, then try again.',
    })
  }

  const balance = Number(actor.stars) || 0
  if (priceStars > 0 && balance < priceStars) {
    return res.status(400).json({
      message: `You need ${priceStars} Stars in your GiftedForge balance to send this gift (you have ${balance}). Top up from Wallet.`,
    })
  }

  if (priceStars > 0) {
    actor.stars = balance - priceStars
    await actor.save()
  }

  try {
    await tgApi('sendGift', {
      user_id: recipientUserId,
      gift_id: giftId,
      ...(text ? { text } : {}),
    })
  } catch (err) {
    if (priceStars > 0) {
      actor.stars = (Number(actor.stars) || 0) + priceStars
      await actor.save()
    }
    return res.status(502).json({ message: err?.message || 'sendGift failed' })
  }

  const actorLabel = actor.username || actor.name
  await AdminTransaction.create({
    icon: '/heart.svg',
    name: 'Telegram gift',
    type: 'Gift',
    fromUser: actorLabel,
    toUser: `tg:${recipientUserId}`,
    amount: priceStars > 0 ? `${priceStars} Stars` : 'Gift',
    feeLabel: `gift_id ${giftId}`,
  })

  res.json({ ok: true, starsRemaining: Number(actor.stars) || 0 })
})

export default router
