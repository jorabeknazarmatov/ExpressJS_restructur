import AdminUser from '../models/AdminUser.js'
import { toGiftListing } from '../utils/formatters.js'

export async function enrichGiftListingsWithSellerWallets(rows) {
  const objs = rows.map((r) => (r && typeof r.toObject === 'function' ? r.toObject() : r))
  const tgIds = [
    ...new Set(
      objs
        .map((d) => d.sellerTelegramId)
        .filter((id) => Number.isFinite(id) && id > 0),
    ),
  ]
  if (!tgIds.length) return objs.map((d) => toGiftListing(d))
  const sellers = await AdminUser.find({ telegramId: { $in: tgIds } })
    .select('telegramId walletAddress')
    .lean()
  const map = new Map(
    sellers.map((s) => [s.telegramId, String(s.walletAddress || '').trim()]),
  )
  return objs.map((d) => ({
    ...toGiftListing(d),
    sellerWalletAddress: map.get(d.sellerTelegramId) || '',
  }))
}
