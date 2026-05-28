import AdminStaff from '../models/AdminStaff.js'
import AdminUser from '../models/AdminUser.js'
import { sanitizeUsername, parseOwnerTelegramIds } from '../utils/sanitize.js'
import { tgApi, validateTelegramWebAppInitData } from './telegramService.js'
import { TELEGRAM_BOT_TOKEN, GIFTEDFORGE_FRONTEND_ORIGIN, GIFTEDFORGE_API_ORIGIN } from '../config/index.js'
import { TELEGRAM_WEBHOOK_SECRET } from '../config/index.js'

/** Admin panel access: Control → Admins (`AdminStaff` collection) only. */
export async function resolveAdminAccess(telegramIdRaw, usernameRaw) {
  const tgId = Number(telegramIdRaw)
  const hasTg = Number.isFinite(tgId) && tgId > 0
  const username = sanitizeUsername(usernameRaw)

  if (hasTg) {
    const byTg = await AdminStaff.findOne({ telegramId: tgId }).lean()
    if (byTg) return { authorized: true, via: 'staff_telegram_id' }
  }
  if (username) {
    const esc = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const byUser = await AdminStaff.findOne({
      username: { $regex: new RegExp(`^${esc}$`, 'i') },
    }).lean()
    if (byUser) return { authorized: true, via: 'staff_username' }
  }

  return { authorized: false, via: null }
}

/** Ensures main owner(s) exist in AdminStaff — runs once per server instance after Mongo connects. */
export async function ensureBootstrapOwnerStaff() {
  let ids = parseOwnerTelegramIds(
    process.env.OWNER_TELEGRAM_IDS || process.env.MAIN_ADMIN_TELEGRAM_ID || '',
  )
  const staffCount = await AdminStaff.countDocuments()
  if (staffCount === 0 && ids.length === 0) ids = [7435118437]
  if (!ids.length) return

  for (const tgId of ids) {
    const linkedUser = await AdminUser.findOne({ telegramId: tgId }).lean()
    const username = linkedUser?.username
      ? sanitizeUsername(linkedUser.username)
      : `@user${tgId}`
    const name = linkedUser?.name || `Owner ${tgId}`
    const email = linkedUser?.email || `owner${tgId}@giftedforge.local`

    const existing = await AdminStaff.findOne({
      $or: [
        { telegramId: tgId },
        {
          username: {
            $regex: new RegExp(`^${username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
          },
        },
      ],
    })

    if (existing) {
      const roles = new Set([...(existing.roles || []), 'owner'])
      await AdminStaff.updateOne(
        { _id: existing._id },
        { $set: { telegramId: tgId, roles: [...roles] } },
      )
      continue
    }

    await AdminStaff.create({ name, email, username, telegramId: tgId, roles: ['owner'] })
    console.log(`[bootstrap-owner] AdminStaff upserted for telegramId=${tgId} (${username})`)
  }
}

export async function ensureTelegramMenuButton() {
  if (!TELEGRAM_BOT_TOKEN) return
  try {
    await tgApi('setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: 'Open',
        web_app: { url: GIFTEDFORGE_FRONTEND_ORIGIN },
      },
    })
    console.log('[telegram] Chat menu button set to "Open"')

    const webhookUrl = `${GIFTEDFORGE_API_ORIGIN}/api/telegram/webhook`
    await tgApi('setWebhook', {
      url: webhookUrl,
      secret_token: TELEGRAM_WEBHOOK_SECRET || undefined,
      allowed_updates: ['message', 'edited_message', 'pre_checkout_query'],
    })
    console.log(`[telegram] Webhook set to: ${webhookUrl}`)
  } catch (e) {
    console.error('[telegram] Failed to initialize Telegram bot settings', e?.message || e)
  }
}

export async function adminAuthMiddlewareHandler(req, res, next, TELEGRAM_BOT_TOKEN) {
  if (req.path === '/health' || req.path === '/access-check') return next()

  const initData =
    req.headers['x-telegram-init-data'] || req.body?.initData || req.query?.initData
  if (!initData) {
    console.warn(
      `[admin-auth] [${req._rid}] Missing initData. Path: ${req.path}. Headers:`,
      JSON.stringify(req.headers),
    )
    return res
      .status(401)
      .json({ message: 'Admin authentication required (initData missing)' })
  }

  console.log(`[admin-auth] [${req._rid}] Received initData length: ${initData.length}`)

  try {
    const { telegramUserId, user } = validateTelegramWebAppInitData(initData, TELEGRAM_BOT_TOKEN)
    const access = await resolveAdminAccess(telegramUserId, user.username)
    if (!access.authorized) {
      console.warn(
        `[admin-auth] [${req._rid}] Unauthorized attempt by tgId=${telegramUserId} user=${user.username}`,
      )
      return res.status(403).json({ message: 'Forbidden: You do not have admin privileges' })
    }
    req._adminId = telegramUserId
    next()
  } catch (err) {
    console.error(`[admin-auth] [${req._rid}] Validation failed: ${err.message}`)
    return res.status(err.statusCode || 401).json({ message: err.message })
  }
}
