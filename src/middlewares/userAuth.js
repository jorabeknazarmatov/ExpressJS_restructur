import {
  identityFromReq,
  findPanelUser,
  assertUserCanUsePlatform,
  userBlockPayload,
} from '../services/userService.js'

export async function userAuthMiddleware(req, res, next) {
  const publicGetPaths = ['/market', '/nfts', '/gift-listings', '/platform-settings', '/health']
  const isPublicGet =
    req.method === 'GET' &&
    (publicGetPaths.includes(req.path) || req.path.startsWith('/assets/'))
  const isSharedCollectionView =
    req.method === 'GET' && (req.path === '/home' || req.path === '/profile')

  const needsVerification = !isPublicGet && !isSharedCollectionView

  try {
    const id = identityFromReq(req)

    if (needsVerification && !id.isVerified) {
      return res.status(401).json({
        code: 'AUTH_REQUIRED',
        message: 'Authentication required (open the app from Telegram)',
      })
    }

    const user = await findPanelUser(id.username, id.telegramId, id.walletAddress)
    if (user) assertUserCanUsePlatform(user)

    req._panelUser = user
    req._isVerified = id.isVerified
    return next()
  } catch (err) {
    const statusCode =
      err?.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 403
    return res.status(statusCode).json({
      code:
        err.code || (err.userStatus ? userBlockPayload(err.userStatus).code : 'AUTH_ERROR'),
      message: err.message || 'Access denied',
      status: err.userStatus,
    })
  }
}
