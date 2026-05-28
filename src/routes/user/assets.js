import { Router } from 'express'
import AdminUser from '../../models/AdminUser.js'
import AdminAsset from '../../models/AdminAsset.js'
import AdminTransaction from '../../models/AdminTransaction.js'
import AdminAlert from '../../models/AdminAlert.js'
import AdminSettings from '../../models/AdminSettings.js'
import { toAdminAsset } from '../../utils/formatters.js'
import { parsePageParams, parseSortParam } from '../../utils/pagination.js'
import { sanitizeUsername, normalizeLooseAddress, parseTonAmount } from '../../utils/sanitize.js'
import { ensureUserReferralCode } from '../../utils/referral.js'
import { findPanelUser, resolveOrCreateActorUser, findUserByWalletLoose } from '../../services/userService.js'
import { STARS_PER_TON_NUM } from '../../config/index.js'

const router = Router()

router.get('/:id', async (req, res) => {
  const doc = await AdminAsset.findById(req.params.id)
  if (!doc) return res.status(404).json({ message: 'Asset not found' })
  const { username = '', telegramId = '', walletAddress = '' } = req.query
  const viewer = await findPanelUser(username, telegramId, walletAddress)
  const viewerOwned =
    !!viewer && !!doc.ownerUserId && String(doc.ownerUserId) === String(viewer._id)
  const currentOwner = doc.ownerUserId ? await AdminUser.findById(doc.ownerUserId) : null
  const listingSeller = doc.username
    ? await AdminUser.findOne({ username: sanitizeUsername(doc.username) })
    : null
  return res.json({
    viewerOwned,
    asset: {
      ...toAdminAsset(doc),
      sellerWalletAddress: listingSeller?.walletAddress || undefined,
      ownerWalletAddress: currentOwner?.walletAddress || undefined,
      sellerImg: listingSeller?.img || '/avatari.png',
    },
  })
})

router.post('/:id/offer', async (req, res) => {
  const { offerTon, paymentMethod = 'crypto' } = req.body || {}
  const offer = Number(offerTon)
  if (!Number.isFinite(offer) || offer <= 0) {
    return res.status(400).json({ message: 'offerTon must be a number greater than 0' })
  }

  const asset = await AdminAsset.findById(req.params.id)
  if (!asset) return res.status(404).json({ message: 'Asset not found' })
  if (asset.status !== 'Active') {
    return res.status(409).json({ message: 'This asset is not accepting offers right now' })
  }

  const actor = await resolveOrCreateActorUser(req.body)
  const buyerName = actor.username || actor.name
  const sellerName = asset.username || '@seller'

  const starsEquiv = Math.round(offer * STARS_PER_TON_NUM)
  await AdminTransaction.create({
    icon: '/dollar-square.svg',
    name: `Offer • ${asset.title}`,
    type: 'Swap',
    assetId: asset._id,
    fromUser: buyerName,
    toUser: sellerName,
    amount:
      paymentMethod === 'stars'
        ? `${starsEquiv} Stars (≈ ${offer.toFixed(3)} TON)`
        : `${offer.toFixed(3)} TON`,
    feeLabel:
      paymentMethod === 'stars'
        ? 'Offer intent · settle in Stars if accepted'
        : 'Offer via on-chain / wallet settlement',
  })

  await AdminAlert.create({
    icon: '/danger.svg',
    title: 'New offer submitted',
    subtitle: `${buyerName} offered ${offer.toFixed(3)} TON for ${asset.title}`,
    timeBadge: 'Now',
  })

  console.log(
    `[${req._rid}] offer-created asset=${asset._id} by=${buyerName} amount=${offer.toFixed(3)} TON`,
  )
  return res.status(201).json({ ok: true, message: 'Offer submitted successfully.' })
})

router.post('/:id/buy', async (req, res) => {
  const { paymentMethod = 'crypto', txRef } = req.body || {}
  const asset = await AdminAsset.findById(req.params.id)
  if (!asset) return res.status(404).json({ message: 'Asset not found' })
  if (asset.status !== 'Active') {
    return res.status(409).json({ message: 'This asset has already been sold or removed' })
  }

  const actor = await resolveOrCreateActorUser(req.body)
  const buyerName = actor.username || actor.name
  const sellerName = asset.username || '@seller'

  if (buyerName === sellerName) {
    return res.status(400).json({ message: 'You cannot buy your own listing' })
  }

  const priceTon = parseTonAmount(asset.price)
  const settings = (await AdminSettings.findOne()) || (await AdminSettings.create({}))
  const platformFeePercent = Number(settings.platformFeePercent) || 0

  if (paymentMethod === 'stars') {
    const priceStars = Math.round(priceTon * STARS_PER_TON_NUM)
    if (priceStars < 1) {
      return res.status(400).json({ message: 'Invalid listing price for Stars checkout' })
    }
    const platformFeeStars = Math.round((priceStars * platformFeePercent) / 100)
    const sellerPayoutStars = Math.max(0, priceStars - platformFeeStars)

    const buyerStars = Number(actor.stars) || 0
    if (buyerStars < priceStars) {
      return res.status(400).json({
        message: `Insufficient Stars balance (need ${priceStars}, have ${buyerStars}). Top up in Wallet.`,
      })
    }

    const owner = asset.ownerUserId ? await AdminUser.findById(asset.ownerUserId) : null
    const sellerUser =
      owner ||
      (asset.username
        ? await AdminUser.findOne({ username: sanitizeUsername(asset.username) })
        : null)
    if (!sellerUser) {
      return res.status(409).json({
        message:
          'Seller account is missing for Stars payout. Seller must open the app once to register.',
      })
    }
    if (String(sellerUser._id) === String(actor._id)) {
      return res.status(400).json({ message: 'You cannot buy your own listing' })
    }

    actor.stars = buyerStars - priceStars
    await actor.save()

    sellerUser.stars = (Number(sellerUser.stars) || 0) + sellerPayoutStars
    await sellerUser.save()

    if (platformFeeStars > 0) {
      settings.platformStarsAccrued = (Number(settings.platformStarsAccrued) || 0) + platformFeeStars
      await settings.save()
    }

    asset.status = 'Owned'
    asset.ownerUserId = actor._id
    await asset.save()

    const ref = String(txRef || '').trim() || `stars-${Date.now()}`
    await AdminTransaction.create({
      icon: '/bag-2.svg',
      name: `Purchase • ${asset.title}`,
      type: 'Swap',
      fromUser: buyerName,
      toUser: sellerName,
      amount: `${priceStars} Stars`,
      feeLabel: `In-app Stars · ref ${ref.slice(0, 22)}… | Platform ${platformFeeStars} ★ (${platformFeePercent.toFixed(2)}%) | Seller ${sellerPayoutStars} ★`,
    })

    await AdminAlert.create({
      icon: '/verify.svg',
      title: 'Asset purchased (Stars)',
      subtitle: `${asset.title} purchased by ${buyerName}`,
      timeBadge: 'Now',
    })

    console.log(
      `[${req._rid}] asset-purchased-stars asset=${asset._id} by=${buyerName} stars=${priceStars} feeStars=${platformFeeStars} sellerStars=${sellerPayoutStars}`,
    )
    return res.json({
      ok: true,
      message:
        'Purchase completed with Stars. Open Profile → Your Collection to see it. The seller must send the NFT to your TON wallet on-chain — connect Wallet first and share your address with them.',
    })
  }

  if (paymentMethod !== 'crypto') {
    return res.status(400).json({ message: 'Unsupported payment method' })
  }
  if (!String(txRef || '').trim()) {
    return res.status(400).json({ message: 'txRef is required for on-chain purchase confirmation' })
  }

  const feeReceiver = String(settings.feeReceiverWalletAddress || '').trim()
  const platformFeeTon = Number(((priceTon * platformFeePercent) / 100).toFixed(6))
  const sellerPayoutTon = Number(Math.max(0, priceTon - platformFeeTon).toFixed(6))
  if (platformFeeTon > 0 && !feeReceiver) {
    return res.status(409).json({ message: 'Platform fee receiver wallet is not configured by admin' })
  }

  asset.status = 'Owned'
  asset.ownerUserId = actor._id
  await asset.save()

  await AdminTransaction.create({
    icon: '/bag-2.svg',
    name: `Purchase • ${asset.title}`,
    type: 'Swap',
    fromUser: buyerName,
    toUser: sellerName,
    amount: `${priceTon.toFixed(3)} TON`,
    feeLabel: `On-chain tx ${String(txRef).slice(0, 18)}... | Platform fee ${platformFeeTon.toFixed(3)} TON (${platformFeePercent.toFixed(2)}%) | Seller payout ${sellerPayoutTon.toFixed(3)} TON`,
  })

  await AdminAlert.create({
    icon: '/verify.svg',
    title: 'Asset purchased',
    subtitle: `${asset.title} purchased by ${buyerName}`,
    timeBadge: 'Now',
  })

  console.log(
    `[${req._rid}] asset-purchased asset=${asset._id} by=${buyerName} price=${priceTon.toFixed(3)} fee=${platformFeeTon.toFixed(3)} seller=${sellerPayoutTon.toFixed(3)} tx=${String(txRef).slice(0, 24)}`,
  )
  return res.json({
    ok: true,
    message:
      'Payment recorded. Open Profile → Your Collection to see your item. Connect your TON wallet — the seller must transfer the NFT to your wallet on-chain before it appears in Tonkeeper.',
  })
})

router.post('/:id/transfer', async (req, res) => {
  const { recipientTonAddress, txRef } = req.body || {}
  const recipient = String(recipientTonAddress || '').trim()
  if (!recipient) return res.status(400).json({ message: 'recipientTonAddress is required' })
  if (!String(txRef || '').trim()) {
    return res
      .status(400)
      .json({ message: 'txRef is required after signing the transfer in your wallet' })
  }

  const asset = await AdminAsset.findById(req.params.id)
  if (!asset) return res.status(404).json({ message: 'Asset not found' })

  const actor = await resolveOrCreateActorUser(req.body)
  if (!asset.ownerUserId || String(asset.ownerUserId) !== String(actor._id)) {
    return res.status(403).json({ message: 'You do not own this NFT in the app catalog' })
  }

  const senderNorm = normalizeLooseAddress(actor.walletAddress || '')
  const recipientNorm = normalizeLooseAddress(recipient)
  if (!recipientNorm || recipientNorm.length < 24) {
    return res.status(400).json({ message: 'Invalid recipient TON address' })
  }
  if (senderNorm && senderNorm === recipientNorm) {
    return res.status(400).json({ message: 'Recipient must be a different wallet than yours' })
  }

  let recipientDoc = await findUserByWalletLoose(recipient)
  if (!recipientDoc) {
    recipientDoc = await AdminUser.create({
      name: `Collector ${recipient.slice(0, 8)}…`,
      walletAddress: recipient,
      walletCount: 1,
      balanceLabel: '$0',
      stars: 0,
      status: 'Active',
    })
    await ensureUserReferralCode(recipientDoc)
  }

  const senderLabel = actor.username || actor.name
  const recipientLabel =
    recipientDoc.username ||
    recipientDoc.name ||
    (recipientDoc.telegramId ? `@user${recipientDoc.telegramId}` : recipient.slice(0, 10))

  const recipientHandle =
    sanitizeUsername(recipientDoc.username) ||
    (recipientDoc.telegramId
      ? `@user${recipientDoc.telegramId}`
      : `@collector_${String(recipientDoc._id).slice(-6)}`)

  asset.ownerUserId = recipientDoc._id
  asset.username = recipientHandle
  await asset.save()

  await AdminTransaction.create({
    icon: '/nft.svg',
    name: `Send NFT • ${asset.title}`,
    type: 'Gift',
    fromUser: senderLabel,
    toUser: recipientLabel,
    amount: 'NFT transfer',
    feeLabel: `On-chain tx ${String(txRef).slice(0, 22)}…`,
  })

  console.log(`[${req._rid}] nft-transferred asset=${asset._id} toWallet=${recipient.slice(0, 12)}…`)
  return res.json({ ok: true, message: 'NFT transferred. Listing now shows the recipient as owner.' })
})

export default router
