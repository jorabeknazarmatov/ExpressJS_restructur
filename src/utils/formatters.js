export function fmtDate(date) {
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  })
}

export function minutesAgoLabel(createdAt) {
  const diffMs = Date.now() - new Date(createdAt).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs} hr`
  return `${Math.floor(hrs / 24)} day`
}

export function toAdminUser(doc) {
  const rawBalance = String(doc.balanceLabel || '').trim()
  const balanceLabel = /^Connected\s/i.test(rawBalance) || !rawBalance ? '$0' : rawBalance
  return {
    id: String(doc._id),
    img: doc.img,
    name: doc.name,
    walletCount: doc.walletCount,
    balanceLabel,
    stars: doc.stars,
    joinDate: fmtDate(doc.createdAt),
    status: doc.status,
    email: doc.email,
    username: doc.username,
    walletAddress: doc.walletAddress,
    referralCode: doc.referralCode,
    referredByCode: doc.referredByCode,
    referralCount: Number(doc.referralCount) || 0,
    referralEarnedUsd: Number(doc.referralEarnedUsd) || 0,
    referralPendingUsd: Number(doc.referralPendingUsd) || 0,
  }
}

export function toAdminAsset(doc) {
  return {
    id: String(doc._id),
    nft: doc.nft,
    title: doc.title,
    username: doc.username,
    tokenId: doc.tokenId || undefined,
    metadataUrl: doc.metadataUrl || undefined,
    nftItemAddress: doc.nftItemAddress || undefined,
    collectionAddress: doc.collectionAddress || undefined,
    category: doc.category,
    marketTab: doc.marketTab,
    price: doc.price,
    status: doc.status,
    ownerUserId: doc.ownerUserId ? String(doc.ownerUserId) : undefined,
  }
}

export function toAdminTx(doc) {
  return {
    id: String(doc._id),
    icon: doc.icon,
    name: doc.name,
    type: doc.type,
    fromUser: doc.fromUser,
    toUser: doc.toUser,
    timeLabel: minutesAgoLabel(doc.createdAt),
    amount: doc.amount,
    feeLabel: doc.feeLabel,
    status: doc.status || 'Pending',
    assetId: doc.assetId ? String(doc.assetId) : undefined,
  }
}

export function toAdminStaff(doc) {
  const roles = doc.roles ?? []
  return {
    id: String(doc._id),
    name: doc.name,
    email: doc.email,
    username: doc.username,
    telegramId: doc.telegramId != null ? Number(doc.telegramId) : undefined,
    roles,
    isOwner: roles.includes('owner'),
    online: !!doc.online,
    createdAt: fmtDate(doc.createdAt),
  }
}

export function toAdminAlert(doc) {
  return {
    id: String(doc._id),
    icon: doc.icon,
    title: doc.title,
    subtitle: doc.subtitle,
    timeBadge: doc.timeBadge,
  }
}

export function toGiftListing(doc) {
  if (!doc) return null
  const priceTonNum = Number(doc.priceTon) || 0
  const priceStarsNum = Number(doc.priceStars) || 0
  const pricingRaw = String(doc.pricing || '').trim()
  const pricing =
    pricingRaw === 'ton' || pricingRaw === 'stars'
      ? pricingRaw
      : priceTonNum > 0
        ? 'ton'
        : 'stars'

  return {
    id: String(doc._id),
    sellerTelegramId: doc.sellerTelegramId,
    sellerUsername: doc.sellerUsername || '',
    giftId: doc.giftId,
    ownedGiftId: doc.ownedGiftId || '',
    giftKind: doc.giftKind || 'regular',
    emoji: doc.emoji || '🎁',
    label: doc.label || 'Gift',
    telegramStarCost: Number(doc.telegramStarCost) || 0,
    pricing,
    priceStars: priceStarsNum,
    priceTon: priceTonNum,
    status: doc.status,
    buyerTelegramId: doc.buyerTelegramId,
    buyerUsername: doc.buyerUsername || '',
    soldAt: doc.soldAt ? doc.soldAt.toISOString() : undefined,
    createdAt: doc.createdAt ? doc.createdAt.toISOString() : undefined,
    sellerWalletAddress: '',
  }
}
