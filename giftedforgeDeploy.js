/**
 * Deployment-time constants for GiftedForge.
 * EMBEDDED_TELEGRAM_BOT_TOKEN: set only for testing — production uses env TELEGRAM_BOT_TOKEN.
 * Leave empty strings for production deploys.
 */
export const EMBEDDED_TELEGRAM_BOT_TOKEN = ''
export const GIFTEDFORGE_FRONTEND_ORIGIN = process.env.GIFTEDFORGE_FRONTEND_ORIGIN || 'https://giftedforge.app'
export const GIFTEDFORGE_API_ORIGIN = process.env.GIFTEDFORGE_API_ORIGIN || 'https://api.giftedforge.app'
