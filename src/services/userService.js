import AdminUser from '../models/AdminUser.js'
import AdminStaff from '../models/AdminStaff.js'
import { sanitizeUsername, normalizeLooseAddress } from '../utils/sanitize.js'
import { validateTelegramWebAppInitData } from './telegramService.js'
import { TELEGRAM_BOT_TOKEN } from '../config/index.js'

export function identityFromReq(req) {
  const q = req.query || {}
  const b = req.body || {}
  const initData = req.headers['x-telegram-init-data'] || b.initData || q.initData

  let verifiedTgId = null
  let verifiedUsername = null

  if (initData) {
    try {
      const { telegramUserId, user } = validateTelegramWebAppInitData(
        initData,
        TELEGRAM_BOT_TOKEN,
      )
      verifiedTgId = telegramUserId
      verifiedUsername = user.username
    } catch (err) {
      const e = new Error(err.message || 'Invalid initData')
      e.statusCode = 401
      throw e
    }
  }

  return {
    username: verifiedUsername || sanitizeUsername(q.username || b.username),
    telegramId: verifiedTgId || Number(q.telegramId || b.telegramId) || null,
    walletAddress: String(q.walletAddress || b.walletAddress || '').trim(),
    isVerified: !!verifiedTgId,
  }
}

export async function findUserByIdentityPriority({ username, telegramId, walletAddress }) {
  const q = sanitizeUsername(username)
  const tgId = Number(telegramId)
  const hasTg = Number.isFinite(tgId) && tgId > 0
  const w = String(walletAddress || '').trim()

  if (hasTg) {
    const byTg = await AdminUser.findOne({ telegramId: tgId })
    if (byTg) return byTg
  }
  if (q) {
    const byUsername = await AdminUser.findOne({ username: q })
    if (byUsername) return byUsername
  }
  if (w) {
    const byWallet = await AdminUser.findOne({ walletAddress: w })
    if (byWallet) return byWallet
  }
  return null
}

export async function findUserByWalletLoose(walletRaw) {
  const norm = normalizeLooseAddress(walletRaw)
  if (!norm) return null
  const candidates = await AdminUser.find({
    walletAddress: { $exists: true, $nin: [null, ''] },
  })
    .select('_id username name walletAddress telegramId stars img balanceLabel walletCount status')
    .limit(5000)
    .lean()
  for (const u of candidates) {
    if (normalizeLooseAddress(u.walletAddress) === norm) return u
  }
  return null
}

export async function findPanelUser(usernameRaw, telegramIdRaw, walletRaw) {
  const q = sanitizeUsername(usernameRaw)
  const tgId = Number(telegramIdRaw)
  const hasTg = Number.isFinite(tgId) && tgId > 0
  const w = String(walletRaw || '').trim()
  return findUserByIdentityPriority({
    username: q,
    telegramId: hasTg ? tgId : null,
    walletAddress: w,
  })
}

const BLOCKED_USER_STATUSES = new Set(['Banned', 'Suspended'])

export function isUserAccessBlocked(status) {
  return BLOCKED_USER_STATUSES.has(String(status || ''))
}

export function userBlockPayload(status) {
  const s = String(status || 'Banned')
  const isBanned = s === 'Banned'
  return {
    code: isBanned ? 'USER_BANNED' : 'USER_SUSPENDED',
    message: isBanned
      ? 'Your account has been banned. You cannot use GiftedForge.'
      : 'Your account is suspended. Contact support to restore access.',
    status: s,
  }
}

export function assertUserCanUsePlatform(user) {
  if (!user || !isUserAccessBlocked(user.status)) return
  const payload = userBlockPayload(user.status)
  const err = new Error(payload.message)
  err.statusCode = 403
  err.code = payload.code
  err.userStatus = payload.status
  throw err
}

export async function resolveOrCreateActorUser(payload = {}) {
  const { telegramId, firstName, lastName, username, photoUrl, walletAddress, walletType } =
    payload

  const tgId = Number(telegramId)
  const hasTg = Number.isFinite(tgId) && tgId > 0
  const normalizedUsername = sanitizeUsername(username)
  const normalizedWallet = String(walletAddress || '').trim()

  if (!hasTg && !normalizedUsername && !normalizedWallet) {
    const err = new Error('user identity is required (telegramId, username or walletAddress)')
    err.statusCode = 400
    throw err
  }

  let user = await findUserByIdentityPriority({
    username: normalizedUsername,
    telegramId: hasTg ? tgId : null,
    walletAddress: normalizedWallet,
  })

  const displayName =
    `${String(firstName || '').trim()} ${String(lastName || '').trim()}`.trim() ||
    normalizedUsername ||
    (hasTg ? `Telegram ${tgId}` : 'Wallet User')

  if (!user) {
    user = await AdminUser.create({
      telegramId: hasTg ? tgId : undefined,
      name: displayName,
      username: normalizedUsername || undefined,
      img: photoUrl || '/white-man.jpg',
      walletAddress: normalizedWallet || undefined,
      walletCount: normalizedWallet ? 1 : 0,
      balanceLabel: '$0',
      stars: 0,
      status: 'Active',
    })
    return user
  }

  assertUserCanUsePlatform(user)
  if (hasTg) user.telegramId = tgId
  user.name = displayName
  user.username = normalizedUsername || user.username
  user.img = photoUrl || user.img || '/white-man.jpg'
  if (normalizedWallet) {
    user.walletAddress = normalizedWallet
    user.walletCount = Math.max(1, Number(user.walletCount || 0))
    if (!user.balanceLabel) user.balanceLabel = '$0'
  }
  await user.save()
  return user
}

export async function linkStaffTelegramIdFromSession(telegramId, username) {
  const tgId = Number(telegramId)
  if (!Number.isFinite(tgId) || tgId <= 0) return
  const u = sanitizeUsername(username)
  if (!u) return
  const esc = u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  await AdminStaff.updateMany(
    { username: { $regex: new RegExp(`^${esc}$`, 'i') } },
    { $set: { telegramId: tgId } },
  )
}

export function listingHandlesForUser(userRow, usernameRaw) {
  const handles = new Set()
  const q = sanitizeUsername(usernameRaw)
  if (q) handles.add(q)
  if (userRow?.username) handles.add(userRow.username)
  if (userRow?.telegramId != null) handles.add(`@user${userRow.telegramId}`)
  return [...handles]
}

export function buildUserCollectionQuery(userRow, handles) {
  const collectionOr = []
  if (userRow?._id) collectionOr.push({ ownerUserId: userRow._id })
  if (handles.length) collectionOr.push({ username: { $in: handles }, status: { $ne: 'Removed' } })
  return collectionOr.length > 0 ? { $or: collectionOr } : null
}
