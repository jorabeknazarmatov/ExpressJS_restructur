import { Router } from 'express'
import AdminUser from '../../models/AdminUser.js'
import AdminTransaction from '../../models/AdminTransaction.js'
import AdminAlert from '../../models/AdminAlert.js'
import AdminSettings from '../../models/AdminSettings.js'
import GiftListing from '../../models/GiftListing.js'
import {
  tgApi,
  validateTelegramWebAppInitData,
  inferOwnedGiftKind,
  findOwnedGiftRawByOwnedId,
  sendGiftMarketplaceDeliver,
} from '../../services/telegramService.js'
import { resolveOrCreateActorUser } from '../../services/userService.js'
import { enrichGiftListingsWithSellerWallets } from '../../services/giftService.js'
import { sanitizeUsername, normalizeLooseAddress } from '../../utils/sanitize.js'
import { parsePageParams } from '../../utils/pagination.js'
import { TELEGRAM_BOT_TOKEN } from '../../config/index.js'

const router = Router()

/** Browse active gift listings (no auth). */
router.get('/', async (req, res) => {
  const search = String(req.query?.search || '').trim()
  const { limit, skip } = parsePageParams(req)
  const q = { status: 'Active' }
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    q.$or = [{ label: rx }, { sellerUsername: rx }, { giftId: rx }]
  }
  const total = await GiftListing.countDocuments(q)
  const rows = await GiftListing.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit)
  res.set('x-total-count', String(total))
  const enriched = await enrichGiftListingsWithSellerWallets(rows)
  res.json(enriched)
})

/** My gift listings (requires initData). */
router.post('/mine', async (req, res) => {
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
  const rows = await GiftListing.find({ sellerTelegramId: telegramUserId })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean()
  const enriched = await enrichGiftListingsWithSellerWallets(rows)
  res.json({ listings: enriched })
})

/** List a regular Telegram gift for sale. */
router.post('/', async (req, res) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return res
      .status(503)
      .json({ message: 'Telegram bot is not configured (TELEGRAM_BOT_TOKEN).' })
  }
  const initData = String(req.body?.initData || '').trim()
  const ownedGiftId = String(req.body?.ownedGiftId || '').trim()
  const pricingRaw = String(req.body?.pricing || '').trim().toLowerCase()
  const pricing = pricingRaw === 'ton' || pricingRaw === 'stars' ? pricingRaw : ''

  if (!initData) return res.status(400).json({ message: 'initData is required' })
  if (!ownedGiftId) return res.status(400).json({ message: 'ownedGiftId is required' })
  if (!pricing) return res.status(400).json({ message: 'pricing must be "ton" or "stars"' })

  const priceStars = Math.floor(Number(req.body?.priceStars))
  const priceTon = Number.parseFloat(String(req.body?.priceTon ?? '').replace(/[^\d.]/g, ''))

  if (pricing === 'stars') {
    if (!Number.isFinite(priceStars) || priceStars < 1) {
      return res.status(400).json({ message: 'priceStars must be an integer >= 1' })
    }
  } else {
    const MIN_TON = 0.001
    if (!Number.isFinite(priceTon) || priceTon < MIN_TON) {
      return res
        .status(400)
        .json({ message: `priceTon must be a number >= ${MIN_TON} TON` })
    }
  }

  let telegramUserId
  let userUnsafe
  try {
    const v = validateTelegramWebAppInitData(initData, TELEGRAM_BOT_TOKEN)
    telegramUserId = v.telegramUserId
    userUnsafe = v.user || {}
  } catch (e) {
    return res.status(e.statusCode || 401).json({ message: e.message })
  }

  let rawGift
  try {
    rawGift = await findOwnedGiftRawByOwnedId(telegramUserId, ownedGiftId)
  } catch (e) {
    return res
      .status(e.statusCode || 502)
      .json({ message: e.message || 'getUserGifts failed' })
  }
  if (!rawGift) {
    return res.status(404).json({
      message: 'Gift not found in your Telegram inventory (check owned id).',
    })
  }
  if (inferOwnedGiftKind(rawGift) !== 'regular') {
    return res.status(400).json({
      message:
        'Only regular Telegram gifts can be listed. Unique / upgraded gifts need Telegram transfer APIs.',
    })
  }
  const gid = String(rawGift.gift?.id || '').trim()
  if (!gid)
    return res.status(400).json({ message: 'Could not read gift catalog id from this item.' })

  const activeCount = await GiftListing.countDocuments({
    sellerTelegramId: telegramUserId,
    status: 'Active',
  })
  if (activeCount >= 30) {
    return res
      .status(400)
      .json({ message: 'You already have 30 active gift listings. Cancel one first.' })
  }

  const dupOpen = await GiftListing.findOne({
    sellerTelegramId: telegramUserId,
    ownedGiftId,
    status: { $in: ['Active', 'Processing'] },
  })
    .select('_id')
    .lean()
  if (dupOpen) {
    return res.status(409).json({
      message:
        'This inventory gift already has an active listing or a payment in progress. Cancel that listing before creating another.',
    })
  }

  let available
  try {
    available = await tgApi('getAvailableGifts', {})
  } catch (e) {
    return res
      .status(e.statusCode || 502)
      .json({ message: e.message || 'getAvailableGifts failed' })
  }
  const meta = (available.gifts || []).find((x) => String(x?.id) === gid)
  const telegramStarCost = Math.max(0, Number(meta?.star_count) || 0)

  const settings = (await AdminSettings.findOne()) || (await AdminSettings.create({}))
  const platformFeePercent = Number(settings.platformFeePercent) || 0

  if (pricing === 'stars') {
    const platformFeeStars = Math.round((priceStars * platformFeePercent) / 100)
    const sellerNet = priceStars - platformFeeStars - telegramStarCost
    if (sellerNet < 1) {
      return res.status(400).json({
        message: `Price too low after ${telegramStarCost} ★ Telegram send cost and ${platformFeeStars} ★ platform fee (${platformFeePercent}%). Increase priceStars.`,
      })
    }
  } else {
    const platformFeeTon = Number(((priceTon * platformFeePercent) / 100).toFixed(9))
    const sellerPayoutTon = Number(Math.max(0, priceTon - platformFeeTon).toFixed(9))
    if (sellerPayoutTon <= 0) {
      return res
        .status(400)
        .json({ message: 'Price too low after platform fee — increase priceTon.' })
    }

    const sellerRow = await AdminUser.findOne({ telegramId: telegramUserId }).lean()
    if (!sellerRow) {
      return res.status(400).json({
        message:
          'Open GiftedForge in Telegram once and connect Wallet (TON or EVM) for payouts.',
      })
    }
    const w = String(sellerRow.walletAddress || '').trim()
    if (!w || normalizeLooseAddress(w).length < 24) {
      return res.status(400).json({
        message:
          'Connect a wallet under Wallet before listing gifts for TON-priced sales (TON or EVM payout address).',
      })
    }

    try {
      await resolveOrCreateActorUser({
        telegramId: telegramUserId,
        firstName: userUnsafe.first_name,
        lastName: userUnsafe.last_name,
        username: sellerRow.username,
        photoUrl: userUnsafe.photo_url,
        walletAddress: w,
      })
    } catch (e) {
      return res.status(400).json({ message: e.message || 'Could not sync seller profile.' })
    }
  }

  const st = rawGift.gift?.sticker || {}
  const label = String(rawGift.text || `Gift ${gid}`)
    .trim()
    .slice(0, 120)
  const sellerUsername = String(userUnsafe?.username || '')
    ? `@${String(userUnsafe.username).replace(/^@/, '')}`
    : ''

  const doc = await GiftListing.create({
    sellerTelegramId: telegramUserId,
    sellerUsername,
    giftId: gid,
    ownedGiftId,
    giftKind: 'regular',
    emoji: st.emoji || '🎁',
    label,
    telegramStarCost,
    pricing,
    priceStars: pricing === 'stars' ? priceStars : 0,
    priceTon: pricing === 'ton' ? Number(priceTon.toFixed(9)) : 0,
    status: 'Active',
  })
  const enriched = await enrichGiftListingsWithSellerWallets([doc])
  res.status(201).json({ ok: true, listing: enriched[0] })
})

router.post('/:id/cancel', async (req, res) => {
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
  const doc = await GiftListing.findById(req.params.id)
  if (!doc) return res.status(404).json({ message: 'Listing not found' })
  if (doc.sellerTelegramId !== telegramUserId) {
    return res.status(403).json({ message: 'You can only cancel your own listings.' })
  }
  if (doc.status !== 'Active') {
    return res.status(409).json({ message: 'This listing is no longer active.' })
  }
  doc.status = 'Cancelled'
  await doc.save()
  const enriched = await enrichGiftListingsWithSellerWallets([doc])
  res.json({ ok: true, listing: enriched[0] })
})

router.post('/:id/buy', async (req, res) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return res
      .status(503)
      .json({ message: 'Telegram bot is not configured (TELEGRAM_BOT_TOKEN).' })
  }
  const paymentMethod = String(req.body?.paymentMethod || 'stars').trim().toLowerCase()
  const txRef = String(req.body?.txRef || '').trim()
  const initData = String(req.body?.initData || '').trim()
  if (!initData) return res.status(400).json({ message: 'initData is required' })
  let buyerTelegramId
  let buyerUnsafe
  try {
    const v = validateTelegramWebAppInitData(initData, TELEGRAM_BOT_TOKEN)
    buyerTelegramId = v.telegramUserId
    buyerUnsafe = v.user || {}
  } catch (e) {
    return res.status(e.statusCode || 401).json({ message: e.message })
  }

  const listingDoc = await GiftListing.findById(req.params.id)
  if (!listingDoc || listingDoc.status !== 'Active') {
    return res.status(404).json({ message: 'Listing not found or already sold.' })
  }
  if (listingDoc.sellerTelegramId === buyerTelegramId) {
    return res.status(400).json({ message: 'You cannot buy your own gift listing.' })
  }

  try {
    await resolveOrCreateActorUser({
      ...req.body,
      telegramId: buyerTelegramId,
      firstName: buyerUnsafe.first_name,
      lastName: buyerUnsafe.last_name,
      username: buyerUnsafe.username ? sanitizeUsername(buyerUnsafe.username) : undefined,
      photoUrl: buyerUnsafe.photo_url,
      languageCode: buyerUnsafe.language_code,
    })
  } catch (e) {
    return res
      .status(e.statusCode || 400)
      .json({ message: e.message || 'Buyer profile could not be resolved' })
  }

  const priceTonListed = Number(listingDoc.priceTon) || 0
  const priceStarsListed = Number(listingDoc.priceStars) || 0
  const pricing =
    listingDoc.pricing === 'ton' || listingDoc.pricing === 'stars'
      ? listingDoc.pricing
      : priceTonListed > 0
        ? 'ton'
        : 'stars'

  const unlock = async () => {
    await GiftListing.updateOne({ _id: listingDoc._id }, { $set: { status: 'Active' } })
  }

  const locked = await GiftListing.findOneAndUpdate(
    { _id: listingDoc._id, status: 'Active' },
    { $set: { status: 'Processing' } },
    { new: true },
  )
  if (!locked) {
    return res.status(409).json({ message: 'This listing was just purchased or removed.' })
  }

  let available
  try {
    available = await tgApi('getAvailableGifts', {})
  } catch (e) {
    await unlock()
    return res
      .status(e.statusCode || 502)
      .json({ message: e.message || 'getAvailableGifts failed' })
  }
  const meta = (available.gifts || []).find((x) => String(x?.id) === listingDoc.giftId)
  if (!meta) {
    await unlock()
    return res
      .status(409)
      .json({ message: 'This gift type is no longer available from Telegram for delivery.' })
  }
  const telegramStarCost = Math.max(0, Number(meta.star_count) || 0)

  const settings = (await AdminSettings.findOne()) || (await AdminSettings.create({}))
  const platformFeePercent = Number(settings.platformFeePercent) || 0

  const buyer = await AdminUser.findOne({ telegramId: buyerTelegramId })
  if (!buyer) {
    await unlock()
    return res
      .status(400)
      .json({ message: 'Open GiftedForge in Telegram once so your account exists.' })
  }
  const seller = await AdminUser.findOne({ telegramId: listingDoc.sellerTelegramId })
  if (!seller) {
    await unlock()
    return res
      .status(409)
      .json({ message: 'Seller account missing — seller must open the app once.' })
  }

  const finalizeSold = async (amountLabel, feeLabel) => {
    const buyerName = buyer.username || buyer.name
    const sellerName = seller.username || seller.name
    const buyerUsername = buyerUnsafe?.username
      ? `@${String(buyerUnsafe.username).replace(/^@/, '')}`
      : ''

    locked.status = 'Sold'
    locked.buyerTelegramId = buyerTelegramId
    locked.buyerUsername = buyerUsername
    locked.soldAt = new Date()
    await locked.save()

    await AdminTransaction.create({
      icon: pricing === 'ton' ? '/bag-2.svg' : '/star.svg',
      name: `Gift marketplace • ${listingDoc.label || 'Gift'}`,
      type: 'Swap',
      fromUser: buyerName,
      toUser: sellerName,
      amount: amountLabel,
      feeLabel,
    })
    await AdminAlert.create({
      icon: '/verify.svg',
      title: 'Gift sold (marketplace)',
      subtitle: `${listingDoc.label || 'Gift'} — buyer ${buyerName}`,
      timeBadge: 'Now',
    })
  }

  const deliverGiftToBuyer = async () => {
    const buyerStarsBefore = Number(buyer.stars) || 0
    if (telegramStarCost > 0 && buyerStarsBefore < telegramStarCost) {
      await unlock()
      const err = new Error(
        `Telegram delivery needs ${telegramStarCost} Stars in your GiftedForge balance (covers Telegram's send quota). You have ${buyerStarsBefore}.`,
      )
      err.statusCode = 400
      throw err
    }
    let debited = 0
    if (telegramStarCost > 0) {
      debited = telegramStarCost
      buyer.stars = buyerStarsBefore - telegramStarCost
      await buyer.save()
    }
    try {
      await sendGiftMarketplaceDeliver(buyerTelegramId, listingDoc.giftId)
    } catch (tgErr) {
      if (debited > 0) {
        buyer.stars = buyerStarsBefore
        await buyer.save()
      }
      await unlock()
      const err = new Error(
        tgErr?.message || 'Telegram could not deliver the gift to your profile.',
      )
      err.statusCode = 502
      throw err
    }
  }

  try {
    if (pricing === 'ton') {
      if (paymentMethod !== 'crypto') {
        await unlock()
        return res
          .status(400)
          .json({ message: 'This listing is priced in TON — pay with crypto (wallet).' })
      }
      if (!txRef) {
        await unlock()
        return res
          .status(400)
          .json({ message: 'txRef is required after completing your TON transfer' })
      }

      const priceTon = Number(priceTonListed)
      const platformFeeTon = Number(((priceTon * platformFeePercent) / 100).toFixed(9))
      const sellerPayoutTon = Number(Math.max(0, priceTon - platformFeeTon).toFixed(9))
      const feeReceiver = String(settings.feeReceiverWalletAddress || '').trim()

      if (platformFeeTon > 0 && !feeReceiver) {
        await unlock()
        return res
          .status(409)
          .json({ message: 'Platform fee receiver wallet is not configured by admin' })
      }
      if (sellerPayoutTon <= 0) {
        await unlock()
        return res.status(409).json({ message: 'Listing price no longer covers platform fee.' })
      }

      const sellerWallet = String(seller.walletAddress || '').trim()
      if (!sellerWallet || normalizeLooseAddress(sellerWallet).length < 24) {
        await unlock()
        return res.status(409).json({
          message: 'Seller has no valid payout wallet on file — they must connect Wallet.',
        })
      }

      await deliverGiftToBuyer()

      await finalizeSold(
        `${priceTon.toFixed(4)} TON`,
        `TON · tx ${txRef.slice(0, 18)}… | Platform ${platformFeeTon.toFixed(4)} TON (${platformFeePercent.toFixed(2)}%) | Seller ${sellerPayoutTon.toFixed(4)} TON | Telegram delivery ${telegramStarCost} ★ from buyer balance`,
      )

      return res.json({
        ok: true,
        message:
          'Purchase complete. The gift was delivered to your Telegram profile. TON was sent from your wallet to the seller and platform as shown in your wallet app.',
        starsRemaining: Number(buyer.stars) || 0,
      })
    }

    if (paymentMethod !== 'stars') {
      await unlock()
      return res
        .status(400)
        .json({ message: 'This listing is priced in Stars — pay with in-app Stars.' })
    }

    const priceStars = Number(priceStarsListed)
    const platformFeeStars = Math.round((priceStars * platformFeePercent) / 100)
    const sellerPayoutStars = priceStars - platformFeeStars - telegramStarCost
    if (sellerPayoutStars < 1) {
      await unlock()
      return res.status(409).json({
        message: 'Listing price no longer covers Telegram fees. Ask seller to update.',
      })
    }

    const buyerStarsBefore = Number(buyer.stars) || 0
    if (buyerStarsBefore < priceStars) {
      await unlock()
      return res.status(400).json({
        message: `Insufficient Stars (need ${priceStars}, have ${buyerStarsBefore}). Top up in Wallet.`,
      })
    }

    buyer.stars = buyerStarsBefore - priceStars
    await buyer.save()

    try {
      await sendGiftMarketplaceDeliver(buyerTelegramId, listingDoc.giftId)
    } catch (err) {
      buyer.stars = buyerStarsBefore
      await buyer.save()
      await unlock()
      return res
        .status(502)
        .json({ message: err?.message || 'Telegram could not deliver the gift.' })
    }

    seller.stars = (Number(seller.stars) || 0) + sellerPayoutStars
    if (platformFeeStars > 0) {
      settings.platformStarsAccrued =
        (Number(settings.platformStarsAccrued) || 0) + platformFeeStars
      await settings.save()
    }
    await seller.save()

    await finalizeSold(
      `${priceStars} Stars`,
      `Stars · Platform ${platformFeeStars} ★ (${platformFeePercent.toFixed(2)}%) · Seller ${sellerPayoutStars} ★ · Telegram cost ${telegramStarCost} ★`,
    )

    return res.json({
      ok: true,
      message: 'Purchase complete. The gift was sent to your Telegram account from the bot.',
      starsRemaining: Number(buyer.stars) || 0,
    })
  } catch (e) {
    if (!e.statusCode || e.statusCode >= 500) {
      console.error('[gift-buy]', e)
    }
    const code = Number(e.statusCode) || 500
    return res.status(code).json({ message: e.message || 'Gift purchase failed' })
  }
})

export default router
