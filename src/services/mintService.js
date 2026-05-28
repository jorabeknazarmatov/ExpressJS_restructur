import AdminAsset from '../models/AdminAsset.js'
import AdminTransaction from '../models/AdminTransaction.js'
import AdminAlert from '../models/AdminAlert.js'
import PendingMint from '../models/PendingMint.js'
import { resolveOrCreateActorUser } from './userService.js'
import { resolveNftItemAddressTonApi, fetchAccountEventsForMint } from './tonService.js'
import { toAdminAsset } from '../utils/formatters.js'
import {
  normalizeLooseAddress,
  tonTransferRecipientAddress,
  tonTransferSenderAddress,
  tonTransferAmountNano,
} from '../utils/sanitize.js'
import { MINT_FEE_TON, MINT_REQUIRE_CHAIN_VERIFY } from '../config/index.js'

export function createPendingMintPayload(body = {}) {
  const {
    clientMintId,
    walletAddress,
    collectionAddress,
    title,
    description,
    image,
    metadataUrl,
    category = 'Collectibles',
    marketTab = 'Explore',
    priceTon,
    txRef,
    tokenId,
    telegramId,
    firstName,
    lastName,
    username,
    photoUrl,
    languageCode,
    walletType = 'TON',
  } = body

  if (!String(clientMintId || '').trim()) {
    const err = new Error('clientMintId is required')
    err.statusCode = 400
    throw err
  }
  if (!String(walletAddress || '').trim()) {
    const err = new Error('walletAddress is required')
    err.statusCode = 400
    throw err
  }
  if (!String(collectionAddress || '').trim()) {
    const err = new Error('collectionAddress is required')
    err.statusCode = 400
    throw err
  }
  if (!String(title || '').trim()) {
    const err = new Error('title is required')
    err.statusCode = 400
    throw err
  }
  const priceNum = Number(priceTon)
  if (!Number.isFinite(priceNum) || priceNum <= 0) {
    const err = new Error('priceTon must be a number greater than 0')
    err.statusCode = 400
    throw err
  }

  return {
    clientMintId: String(clientMintId).trim(),
    walletAddress: String(walletAddress).trim(),
    collectionAddress: String(collectionAddress).trim(),
    title: String(title).trim(),
    description: String(description || '').trim(),
    image: String(image || '').trim(),
    metadataUrl: String(metadataUrl || '').trim(),
    category: String(category || 'Collectibles').trim(),
    marketTab: String(marketTab || 'Explore').trim(),
    priceTon: priceNum,
    txRef: String(txRef || '').trim() || undefined,
    tokenId: tokenId !== undefined && tokenId !== null ? String(tokenId) : undefined,
    telegramId: telegramId ? Number(telegramId) : undefined,
    firstName: String(firstName || '').trim() || undefined,
    lastName: String(lastName || '').trim() || undefined,
    username: String(username || '').trim() || undefined,
    photoUrl: String(photoUrl || '').trim() || undefined,
    languageCode: String(languageCode || '').trim() || undefined,
    walletType: walletType === 'EVM' ? 'EVM' : 'TON',
    status: 'pending',
    verifyError: undefined,
  }
}

export async function verifyTonMintOnChain(pending) {
  const walletAddress = String(pending.walletAddress || '').trim()
  const collectionAddress = String(pending.collectionAddress || '').trim()
  if (!walletAddress || !collectionAddress) return { ok: false, reason: 'missing wallet/collection' }

  const expectedNano = Math.floor(MINT_FEE_TON * 1e9)
  const tolerance = Math.max(Math.floor(0.02 * 1e9), Math.floor(expectedNano * 0.35))
  const collectionNorm = normalizeLooseAddress(collectionAddress)
  const walletNorm = normalizeLooseAddress(walletAddress)
  const createdAtMs = new Date(pending.createdAt).getTime()
  const windowStartMs = Math.max(0, createdAtMs - 15 * 60 * 1000)

  const scanEvents = (events, requireSenderEqWallet) => {
    for (const event of events) {
      const tsMs = Number(event?.timestamp || 0) * 1000
      if (!tsMs || tsMs < windowStartMs) continue
      const actions = Array.isArray(event?.actions) ? event.actions : []
      for (const action of actions) {
        if (action?.type !== 'TonTransfer' || !action?.TonTransfer) continue
        const recipient = normalizeLooseAddress(tonTransferRecipientAddress(action))
        const sender = normalizeLooseAddress(tonTransferSenderAddress(action))
        const amount = tonTransferAmountNano(action.TonTransfer)
        if (recipient !== collectionNorm) continue
        if (requireSenderEqWallet) {
          if (!walletNorm || !sender || sender !== walletNorm) continue
        } else if (sender && walletNorm && sender !== walletNorm) {
          continue
        }
        if (Math.abs(amount - expectedNano) <= tolerance) {
          return {
            ok: true,
            txRef: String(event.event_id || pending.txRef || `event-${Date.now()}`),
          }
        }
      }
    }
    return null
  }

  const walletEvents = await fetchAccountEventsForMint(walletAddress)
  if (walletEvents) {
    const hit = scanEvents(walletEvents, false)
    if (hit) return hit
  }

  const collectionEvents = await fetchAccountEventsForMint(collectionAddress)
  if (collectionEvents) {
    const hit = scanEvents(collectionEvents, true)
    if (hit) return hit
  }

  if (walletEvents == null && collectionEvents == null) {
    return { ok: false, reason: 'tonapi events unavailable' }
  }
  return { ok: false, reason: 'mint transfer not found yet' }
}

export async function syncPendingMintToDb(pending) {
  const actor = await resolveOrCreateActorUser({
    telegramId: pending.telegramId,
    firstName: pending.firstName,
    lastName: pending.lastName,
    username: pending.username,
    photoUrl: pending.photoUrl,
    languageCode: pending.languageCode,
    walletAddress: pending.walletAddress,
    walletType: pending.walletType || 'TON',
  })
  const fallbackHandle = actor.telegramId
    ? `@user${actor.telegramId}`
    : `@user${String(actor._id).slice(-6)}`
  const listingUsername = actor.username || fallbackHandle
  const actorLabel = listingUsername || actor.name

  const existing = await AdminAsset.findOne({
    tokenId: pending.tokenId || undefined,
    ownerUserId: actor._id,
    title: pending.title,
  })
  if (existing) {
    pending.status = 'saved'
    pending.assetId = existing._id
    pending.lastCheckedAt = new Date()
    await pending.save()
    return existing
  }

  const colSaved = String(pending.collectionAddress || '').trim()
  const assetDoc = await AdminAsset.create({
    nft: pending.image || '/crystal-cube.jpg',
    title: pending.title,
    username: listingUsername,
    category: pending.category?.trim() || 'Collectibles',
    marketTab: pending.marketTab === 'StarGifts' ? 'StarGifts' : 'Explore',
    price: `${Number(pending.priceTon).toFixed(3)} TON`,
    status: 'Active',
    ownerUserId: actor._id,
    tokenId: pending.tokenId || undefined,
    metadataUrl: pending.metadataUrl || undefined,
    collectionAddress: colSaved || undefined,
  })

  try {
    const tid = pending.tokenId != null ? String(pending.tokenId).trim() : ''
    if (colSaved && tid) {
      const nftAddr = await resolveNftItemAddressTonApi(colSaved, tid)
      if (nftAddr) {
        assetDoc.nftItemAddress = nftAddr
        await assetDoc.save()
      }
    }
  } catch (err) {
    console.warn('[nft-item-resolve] skipped', err?.message || err)
  }

  await AdminTransaction.create({
    icon: '/nft.svg',
    name: `Mint • ${pending.title}`,
    type: 'Mint',
    fromUser: actorLabel,
    toUser: actorLabel,
    amount: `${Number(pending.priceTon).toFixed(3)} TON`,
    feeLabel: pending.txRef
      ? `Tx ${String(pending.txRef).slice(0, 18)}...`
      : 'Minted and listed',
  })

  await AdminAlert.create({
    icon: '/nft.svg',
    title: 'New NFT minted',
    subtitle: `${actorLabel} minted ${pending.title}${pending.description ? ` — ${pending.description.slice(0, 40)}` : ''}`,
    timeBadge: 'Now',
  })

  pending.status = 'saved'
  pending.assetId = assetDoc._id
  pending.lastCheckedAt = new Date()
  await pending.save()
  return assetDoc
}

export async function reconcilePendingMint(pending) {
  if (pending.status === 'saved') {
    let assetDoc = null
    if (pending.assetId) {
      assetDoc = await AdminAsset.findById(pending.assetId)
    }
    return {
      ok: true,
      state: 'saved',
      assetId: pending.assetId,
      asset: assetDoc ? toAdminAsset(assetDoc) : undefined,
    }
  }

  try {
    if (MINT_REQUIRE_CHAIN_VERIFY) {
      const verify = await verifyTonMintOnChain(pending)
      pending.lastCheckedAt = new Date()
      if (!verify.ok) {
        pending.verifyError = verify.reason
        await pending.save()
        return { ok: false, state: 'pending', reason: verify.reason }
      }
      pending.status = 'confirmed'
      pending.txRef = verify.txRef || pending.txRef
      pending.verifyError = undefined
      await pending.save()
    } else {
      if (!String(pending.txRef || '').trim()) {
        return { ok: false, state: 'pending', reason: 'waiting for wallet confirmation' }
      }
      pending.lastCheckedAt = new Date()
      pending.verifyError = undefined
    }

    const asset = await syncPendingMintToDb(pending)
    return { ok: true, state: 'saved', asset: toAdminAsset(asset) }
  } catch (err) {
    pending.lastCheckedAt = new Date()
    pending.verifyError = err?.message || 'reconcile failed'
    await pending.save()
    return { ok: false, state: 'pending', reason: pending.verifyError }
  }
}
