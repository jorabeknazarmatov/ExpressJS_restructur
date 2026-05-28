import { Router } from 'express'
import AdminUser from '../../models/AdminUser.js'
import { toAdminUser } from '../../utils/formatters.js'
import { sanitizeUsername } from '../../utils/sanitize.js'
import { normalizeReferralCode, ensureUserReferralCode } from '../../utils/referral.js'
import {
  findUserByIdentityPriority,
  isUserAccessBlocked,
  userBlockPayload,
  linkStaffTelegramIdFromSession,
} from '../../services/userService.js'
import { REFERRAL_BONUS_USD } from '../../config/index.js'

const router = Router()

router.post('/', async (req, res) => {
  const {
    telegramId,
    firstName,
    lastName,
    username,
    photoUrl,
    languageCode,
    walletAddress,
    walletType,
    referralCode,
  } = req.body || {}
  const tgId = Number(telegramId)
  const hasTg = Number.isFinite(tgId) && tgId > 0
  const normalizedWallet = String(walletAddress || '').trim()
  const normalizedReferralCode = normalizeReferralCode(referralCode)

  if (!hasTg && !normalizedWallet) {
    return res
      .status(400)
      .json({ code: 'REQUEST_ERROR', message: 'telegramId or walletAddress is required' })
  }

  const normalizedUsername = sanitizeUsername(username)
  const displayName =
    `${String(firstName || '').trim()} ${String(lastName || '').trim()}`.trim() ||
    normalizedUsername ||
    (hasTg ? `Telegram ${tgId}` : 'Wallet User')

  const existing = await findUserByIdentityPriority({
    username: normalizedUsername,
    telegramId: hasTg ? tgId : null,
    walletAddress: normalizedWallet,
  })

  if (existing) {
    if (isUserAccessBlocked(existing.status)) {
      return res.status(403).json(userBlockPayload(existing.status))
    }
    if (hasTg) existing.telegramId = tgId
    existing.name = displayName
    existing.username = normalizedUsername || existing.username
    existing.img = photoUrl || existing.img || '/white-man.jpg'
    if (normalizedWallet) {
      existing.walletAddress = normalizedWallet
      existing.walletCount = Math.max(1, Number(existing.walletCount || 0))
      if (!existing.balanceLabel) existing.balanceLabel = '$0'
    }
    await ensureUserReferralCode(existing)
    if (!existing.referredByCode && normalizedReferralCode) {
      const ownCode = normalizeReferralCode(existing.referralCode)
      if (normalizedReferralCode && normalizedReferralCode !== ownCode) {
        const referrer = await AdminUser.findOne({ referralCode: normalizedReferralCode })
        if (referrer && String(referrer._id) !== String(existing._id)) {
          existing.referredByCode = normalizedReferralCode
          referrer.referralCount = (Number(referrer.referralCount) || 0) + 1
          referrer.referralPendingUsd = Number(
            (Number(referrer.referralPendingUsd || 0) + REFERRAL_BONUS_USD).toFixed(2),
          )
          await referrer.save()
        }
      }
    }
    await existing.save()
    if (hasTg) await linkStaffTelegramIdFromSession(tgId, normalizedUsername || existing.username)
    console.log(
      `[${req._rid}] user-session upsert existing id=${existing._id} tg=${hasTg ? tgId : 'none'} wallet=${normalizedWallet || 'none'}`,
    )
    return res.json({ ok: true, user: toAdminUser(existing) })
  }

  const created = await AdminUser.create({
    telegramId: hasTg ? tgId : undefined,
    name: displayName,
    username: normalizedUsername || undefined,
    img: photoUrl || '/white-man.jpg',
    walletAddress: normalizedWallet || undefined,
    walletCount: normalizedWallet ? 1 : 0,
    balanceLabel: '$0',
    stars: 0,
    status: 'Active',
    referredByCode: normalizedReferralCode || undefined,
  })

  await ensureUserReferralCode(created)
  if (normalizedReferralCode) {
    const ownCode = normalizeReferralCode(created.referralCode)
    if (normalizedReferralCode !== ownCode) {
      const referrer = await AdminUser.findOne({ referralCode: normalizedReferralCode })
      if (referrer && String(referrer._id) !== String(created._id)) {
        created.referredByCode = normalizedReferralCode
        referrer.referralCount = (Number(referrer.referralCount) || 0) + 1
        referrer.referralPendingUsd = Number(
          (Number(referrer.referralPendingUsd || 0) + REFERRAL_BONUS_USD).toFixed(2),
        )
        await Promise.all([created.save(), referrer.save()])
      }
    }
  }

  if (hasTg) await linkStaffTelegramIdFromSession(tgId, normalizedUsername)
  console.log(
    `[${req._rid}] user-session created id=${created._id} tg=${hasTg ? tgId : 'none'} wallet=${normalizedWallet || 'none'}`,
  )
  return res.status(201).json({ ok: true, user: toAdminUser(created) })
})

export default router
