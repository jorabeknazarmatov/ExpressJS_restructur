import 'dotenv/config'
import {
  EMBEDDED_TELEGRAM_BOT_TOKEN,
  GIFTEDFORGE_FRONTEND_ORIGIN,
  GIFTEDFORGE_API_ORIGIN,
} from '../../giftedforgeDeploy.js'

export const PORT = Number(process.env.ADMIN_API_PORT || 4000)

export const MONGODB_URI = process.env.MONGODB_URI?.trim()?.replace(/^['"]|['"]$/g, '')

export const TON_NETWORK = String(process.env.TON_NETWORK || 'mainnet').trim()
export const TON_API_BASE =
  TON_NETWORK === 'mainnet' ? 'https://tonapi.io' : 'https://testnet.tonapi.io'

export const MINT_FEE_TON =
  Number.parseFloat(String(process.env.MINT_FEE_TON || '0.07')) || 0.07

/** If true, listings are created only after TonAPI sees the mint fee transfer (slower, stricter). */
export const MINT_REQUIRE_CHAIN_VERIFY =
  String(process.env.MINT_REQUIRE_CHAIN_VERIFY || '').toLowerCase() === 'true'

const DEFAULT_CLIENT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'https://localhost:5173',
  'https://localhost:5174',
  'https://localhost:5175',
  GIFTEDFORGE_FRONTEND_ORIGIN,
]
const ENV_CLIENT_ORIGINS = String(process.env.ADMIN_CLIENT_ORIGIN || '')
  .split(/[,\s]+/)
  .map((v) => v.trim().replace(/\/+$/, ''))
  .filter(Boolean)

export const CLIENT_ORIGINS = Array.from(
  new Set(
    [...DEFAULT_CLIENT_ORIGINS, ...ENV_CLIENT_ORIGINS].map((o) =>
      String(o).trim().replace(/\/+$/, ''),
    ),
  ),
)

export const ASSET_CATEGORIES = new Set(['3D Art', 'Collectibles', 'Gaming'])
export const MARKET_TABS = new Set(['Explore', 'StarGifts'])

export const REFERRAL_BONUS_USD =
  Number.parseFloat(String(process.env.REFERRAL_BONUS_USD || '5')) || 5

const _embedTok = String(EMBEDDED_TELEGRAM_BOT_TOKEN || '')
  .trim()
  .replace(/^['"]|['"]$/g, '')
const _envTok = String(process.env.TELEGRAM_BOT_TOKEN || '')
  .trim()
  .replace(/^['"]|['"]$/g, '')

/** Non-empty EMBEDDED_TELEGRAM_BOT_TOKEN wins over env. Production: leave embedded empty. */
export const TELEGRAM_BOT_TOKEN =
  _embedTok.length > 15 && _embedTok.includes(':') ? _embedTok : _envTok || _embedTok

export const TELEGRAM_WEBHOOK_SECRET = String(
  process.env.TELEGRAM_WEBHOOK_SECRET || '',
).trim()

/** 1 TON = 200 Stars at display rate */
export const STARS_PER_TON_NUM = 200

export { GIFTEDFORGE_FRONTEND_ORIGIN, GIFTEDFORGE_API_ORIGIN }
