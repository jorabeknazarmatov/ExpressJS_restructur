import { Buffer } from 'node:buffer'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { TELEGRAM_BOT_TOKEN } from '../config/index.js'

export async function tgApi(method, body) {
  if (!TELEGRAM_BOT_TOKEN) {
    const err = new Error('TELEGRAM_BOT_TOKEN is not configured on the server')
    err.statusCode = 500
    throw err
  }
  const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.ok) {
    const msg = data?.description || `Telegram API ${method} failed`
    const err = new Error(msg)
    err.statusCode = 502
    throw err
  }
  return data.result
}

export function validateTelegramWebAppInitData(initData, botToken, maxAgeSec = 86400) {
  const raw = String(initData || '').trim()
  const tok = String(botToken || '').trim()
  if (!raw || !tok) {
    const err = new Error('Missing initData or bot token')
    err.statusCode = 400
    throw err
  }

  const incoming = new URLSearchParams(raw)
  const hash = incoming.get('hash')
  if (!hash) {
    const err = new Error('Missing hash in initData')
    err.statusCode = 401
    throw err
  }

  const tryBuildCheckString = (excludeSignature) => {
    const p = new URLSearchParams(raw)
    p.delete('hash')
    if (excludeSignature) p.delete('signature')
    return [...p.keys()]
      .sort()
      .map((k) => `${k}=${p.get(k)}`)
      .join('\n')
  }

  const verifyDataCheckString = (dataCheckString) => {
    const secretKey = createHmac('sha256', 'WebAppData').update(tok).digest()
    const computed = createHmac('sha256', secretKey).update(dataCheckString).digest('hex')
    try {
      const a = Buffer.from(computed, 'hex')
      const b = Buffer.from(hash, 'hex')
      return a.length === b.length && timingSafeEqual(a, b)
    } catch {
      return false
    }
  }

  // Newer Telegram sends `signature` (Ed25519). Legacy `hash` is HMAC over fields that must not include `signature`.
  let dataCheckString = tryBuildCheckString(true)
  let valid = verifyDataCheckString(dataCheckString)
  if (!valid && incoming.has('signature')) {
    dataCheckString = tryBuildCheckString(false)
    valid = verifyDataCheckString(dataCheckString)
  }

  if (!valid) {
    const botIdHint = tok.includes(':') ? tok.split(':')[0] : 'unknown'
    const err = new Error(
      `Invalid initData signature. Fix: (1) Set TELEGRAM_BOT_TOKEN on THIS API server to the SAME bot that opens the Mini App (bot id in token: ${botIdHint}). ` +
        `(2) Point VITE_USER_API_URL to your API host, or rely on built-in defaults. ` +
        `(3) If bot id above is NOT your Mini App bot: remove stray TELEGRAM_BOT_TOKEN on this host, or set EMBEDDED_TELEGRAM_BOT_TOKEN in server/giftedforgeDeploy.js (embedded wins when set). ` +
        `(4) Redeploy frontend after changing VITE_* env vars.`,
    )
    err.statusCode = 401
    throw err
  }

  const params = new URLSearchParams(raw)
  const authDate = Number(params.get('auth_date'))
  if (!Number.isFinite(authDate) || authDate <= 0) {
    const err = new Error('Invalid auth_date in initData')
    err.statusCode = 401
    throw err
  }
  if (Date.now() / 1000 - authDate > maxAgeSec) {
    const err = new Error('initData expired — reopen the Mini App from Telegram')
    err.statusCode = 401
    throw err
  }
  const userJson = params.get('user')
  if (!userJson) {
    const err = new Error('Missing user in initData')
    err.statusCode = 401
    throw err
  }
  let user
  try {
    user = JSON.parse(userJson)
  } catch {
    const err = new Error('Invalid user in initData')
    err.statusCode = 401
    throw err
  }
  const telegramUserId = Number(user.id)
  if (!Number.isFinite(telegramUserId) || telegramUserId <= 0) {
    const err = new Error('Invalid user id in initData')
    err.statusCode = 401
    throw err
  }
  return { telegramUserId, user }
}

export function mapSenderUser(u) {
  if (!u || typeof u !== 'object') return undefined
  return {
    id: u.id,
    first_name: u.first_name,
    username: u.username,
  }
}

/**
 * Stable id for marketplace listings. Telegram only sends `owned_gift_id` for some
 * business-account gifts; regular profile gifts often omit it — use a composite key.
 */
export function ownedGiftListingId(raw) {
  if (!raw || typeof raw !== 'object') return ''
  const explicit = String(raw.owned_gift_id ?? raw.ownedGiftId ?? '').trim()
  if (explicit) return explicit
  if (inferOwnedGiftKind(raw) !== 'regular') return ''
  const gid = String(raw.gift?.id ?? '').trim()
  const sendDate = Number(raw.send_date)
  if (!gid || !Number.isFinite(sendDate) || sendDate <= 0) return ''
  const senderId =
    raw.sender_user?.id != null && Number.isFinite(Number(raw.sender_user.id))
      ? String(Math.floor(Number(raw.sender_user.id)))
      : '0'
  const textKey = String(raw.text || '')
    .trim()
    .slice(0, 48)
    .replace(/:/g, '_')
  return `gf:${gid}:${sendDate}:${senderId}:${textKey}`
}

export function inferOwnedGiftKind(raw) {
  const t = String(raw?.type || '').toLowerCase()
  if (t === 'regular' || t === 'unique') return t
  const g = raw?.gift || {}
  if (g.gift_id != null || g.base_name != null) return 'unique'
  if (g.id != null) return 'regular'
  return 'unknown'
}

export function normalizeOwnedGiftForClient(raw) {
  if (!raw || typeof raw !== 'object') return { kind: 'unknown' }
  const t = inferOwnedGiftKind(raw)
  if (t === 'regular') {
    const g = raw.gift || {}
    const st = g.sticker || {}
    return {
      kind: 'regular',
      ownedGiftId: ownedGiftListingId(raw) || undefined,
      giftId: g.id,
      sendDate: raw.send_date,
      senderUser: mapSenderUser(raw.sender_user),
      text: raw.text || undefined,
      emoji: st.emoji || '🎁',
      starCount: g.star_count,
      canBeUpgraded: !!raw.can_be_upgraded,
      wasRefunded: !!raw.was_refunded,
    }
  }
  if (t === 'unique') {
    const ug = raw.gift || {}
    const model = ug.model || {}
    const st = model.sticker || {}
    return {
      kind: 'unique',
      ownedGiftId: raw.owned_gift_id || undefined,
      giftId: ug.gift_id,
      baseName: ug.base_name,
      name: ug.name,
      number: ug.number,
      sendDate: raw.send_date,
      senderUser: mapSenderUser(raw.sender_user),
      emoji: st.emoji || '✨',
      canBeTransferred: !!raw.can_be_transferred,
      transferStarCount: raw.transfer_star_count,
    }
  }
  const g = raw.gift || {}
  const st = g.sticker || {}
  return {
    kind: 'unknown',
    type: raw.type,
    sendDate: raw.send_date,
    emoji: st.emoji || '🎁',
  }
}

function rgbIntToCssHex(n) {
  if (n === undefined || n === null || Number.isNaN(Number(n))) return null
  const v = Number(n) >>> 0
  return `#${(v & 0xffffff).toString(16).padStart(6, '0')}`
}

export function normalizeAvailableGiftForClient(g) {
  if (!g || typeof g !== 'object') return null
  const st = g.sticker || {}
  const thumb = st.thumbnail || {}
  const mainStatic = !st.is_animated && !st.is_video
  const previewFileId = thumb.file_id || (mainStatic ? st.file_id : null) || undefined
  const bg = g.background || {}
  const c1 = bg.center_color
  const c2 = bg.edge_color
  const ct = bg.text_color
  const hasBg = c1 != null || c2 != null || ct != null
  const background = hasBg
    ? {
        center: rgbIntToCssHex(c1) || '#8b7fd8',
        edge: rgbIntToCssHex(c2) || '#4b3f9e',
        text: rgbIntToCssHex(ct) || '#ffffff',
      }
    : null
  return {
    id: String(g.id),
    star_count: Number(g.star_count) || 0,
    emoji: st.emoji || '🎁',
    remaining_count: g.remaining_count,
    personal_remaining_count: g.personal_remaining_count,
    upgrade_star_count: g.upgrade_star_count,
    preview_file_id: previewFileId,
    background,
  }
}

export async function findOwnedGiftRawByOwnedId(telegramUserId, ownedGiftId) {
  const target = String(ownedGiftId || '').trim()
  if (!target || !Number.isFinite(telegramUserId) || telegramUserId <= 0) return null
  let offset = ''
  for (let page = 0; page < 12; page++) {
    const payload = { user_id: telegramUserId, limit: 100 }
    if (String(offset).length) payload.offset = String(offset)
    const result = await tgApi('getUserGifts', payload)
    const gifts = result.gifts || []
    const hit = gifts.find(
      (g) => ownedGiftListingId(g) === target || String(g?.owned_gift_id || '').trim() === target,
    )
    if (hit) return hit
    const next = result.next_offset
    if (!next || next === offset || !gifts.length) break
    offset = next
  }
  return null
}

/** Marketplace fulfillment: Telegram `sendGift` → gift on buyer profile. Retries once without caption if Telegram rejects optional text. */
export async function sendGiftMarketplaceDeliver(buyerTelegramId, giftId) {
  try {
    await tgApi('sendGift', {
      user_id: buyerTelegramId,
      gift_id: giftId,
      text: '🎁 GiftedForge marketplace',
    })
  } catch (_e1) {
    await tgApi('sendGift', {
      user_id: buyerTelegramId,
      gift_id: giftId,
    })
  }
}

export function parseStarsTopupInvoicePayload(payload) {
  const s = String(payload || '').trim()
  const m3 = /^stars-topup:(\d+):(\d+):(\d+)$/.exec(s)
  if (m3) {
    return { telegramId: Number(m3[1]), stars: Number(m3[2]), legacy: false }
  }
  const m2 = /^stars-topup:(\d+):(\d+)$/.exec(s)
  if (m2) {
    return { telegramId: Number(m2[1]), stars: null, legacy: true }
  }
  return null
}

/**
 * Telegram Stars (digital goods): Bot API requires answerPreCheckoutQuery within ~10s
 * after pre_checkout_query or checkout fails on mobile and desktop.
 */
export async function answerStarsPreCheckoutIfPresent(update) {
  const pcq = update?.pre_checkout_query
  if (!pcq || typeof pcq !== 'object') return

  const queryId = String(pcq.id || '').trim()
  if (!queryId || !TELEGRAM_BOT_TOKEN) return

  const fromId = Number(pcq.from?.id)
  const currency = String(pcq.currency || '').trim().toUpperCase()
  const totalAmount = Number(pcq.total_amount)
  const payload = String(pcq.invoice_payload || '').trim()

  let ok = true
  let errorMessage = ''

  if (currency !== 'XTR') {
    ok = false
    errorMessage = 'Only Telegram Stars (XTR) are supported.'
  } else if (!Number.isFinite(totalAmount) || totalAmount < 1 || totalAmount > 1_000_000) {
    ok = false
    errorMessage = 'Invalid Stars amount.'
  } else {
    const parsed = parseStarsTopupInvoicePayload(payload)
    if (!parsed) {
      ok = false
      errorMessage = 'Unknown invoice.'
    } else if (!Number.isFinite(fromId) || fromId <= 0 || fromId !== parsed.telegramId) {
      ok = false
      errorMessage = 'This Stars top-up is for a different Telegram account.'
    } else if (!parsed.legacy) {
      if (!Number.isFinite(parsed.stars) || parsed.stars < 1 || parsed.stars !== totalAmount) {
        ok = false
        errorMessage = 'Invoice amount does not match this top-up.'
      }
    }
  }

  const answerBody = { pre_checkout_query_id: queryId, ok }
  if (!ok && errorMessage) answerBody.error_message = errorMessage.slice(0, 250)

  try {
    await tgApi('answerPreCheckoutQuery', answerBody)
  } catch (e) {
    console.error('[telegram-webhook] answerPreCheckoutQuery failed', e?.message || e)
  }
}
