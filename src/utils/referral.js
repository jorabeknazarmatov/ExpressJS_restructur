import AdminUser from '../models/AdminUser.js'

export function normalizeReferralCode(input) {
  const raw = String(input || '')
    .trim()
    .replace(/^#/, '')
  if (!raw) return ''
  const match = raw.match(/REF[0-9A-Z]+/i)
  const code = (match ? match[0] : raw).toUpperCase()
  if (!code.startsWith('REF')) return ''
  return code.replace(/[^A-Z0-9]/g, '')
}

export function defaultReferralCodeForUser(userDoc) {
  if (userDoc?.telegramId) return `REF${String(userDoc.telegramId)}`
  const id = String(userDoc?._id || '')
    .replace(/[^a-fA-F0-9]/g, '')
    .slice(-8)
    .toUpperCase()
  return id ? `REF${id}` : ''
}

export async function ensureUserReferralCode(userDoc) {
  if (!userDoc) return ''
  const existing = normalizeReferralCode(userDoc.referralCode)
  if (existing) return existing

  let next = defaultReferralCodeForUser(userDoc)
  if (!next) return ''
  const owner = await AdminUser.findOne({ referralCode: next })
  if (owner && String(owner._id) !== String(userDoc._id)) {
    next = `${next}${String(userDoc._id).slice(-4).toUpperCase()}`
  }
  userDoc.referralCode = next
  await userDoc.save()
  return next
}
