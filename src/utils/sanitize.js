export function sanitizeUsername(username) {
  const s = String(username || '').trim()
  if (!s) return ''
  return s.startsWith('@') ? s : `@${s.replace(/^@/, '')}`
}

export function normalizeLooseAddress(addr) {
  return String(addr || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function parseTonAmount(value) {
  const n = Number.parseFloat(String(value || '').replace(/[^\d.]/g, ''))
  return Number.isFinite(n) ? n : 0
}

export function tonTransferRecipientAddress(action) {
  if (action?.type !== 'TonTransfer' || !action?.TonTransfer) return ''
  const rec = action.TonTransfer.recipient
  if (!rec) return ''
  if (typeof rec === 'string') return rec
  return rec.address || rec.user_friendly || ''
}

export function tonTransferSenderAddress(action) {
  if (action?.type !== 'TonTransfer' || !action?.TonTransfer) return ''
  const s = action.TonTransfer.sender
  if (!s) return ''
  if (typeof s === 'string') return s
  return s.address || s.user_friendly || ''
}

export function tonTransferAmountNano(tt) {
  const a = tt?.amount
  if (a == null) return 0
  const n = typeof a === 'string' ? Number(a) : Number(a)
  return Number.isFinite(n) ? n : 0
}

export function parseOwnerTelegramIds(raw) {
  const s = String(raw || '').trim()
  if (!s) return []
  return [
    ...new Set(
      s
        .split(/[\s,]+/)
        .map((x) => parseInt(x, 10))
        .filter((n) => Number.isFinite(n) && n > 0),
    ),
  ]
}

export function getProtectedOwnerTelegramIds() {
  const fromEnv = parseOwnerTelegramIds(
    process.env.OWNER_TELEGRAM_IDS || process.env.MAIN_ADMIN_TELEGRAM_ID || '',
  )
  return fromEnv.length ? fromEnv : [7435118437]
}
