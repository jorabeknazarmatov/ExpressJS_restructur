import { TELEGRAM_BOT_TOKEN } from '../config/index.js'
import { validateTelegramWebAppInitData } from '../services/telegramService.js'
import { resolveAdminAccess } from '../services/adminService.js'

export async function adminAuthMiddleware(req, res, next) {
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
