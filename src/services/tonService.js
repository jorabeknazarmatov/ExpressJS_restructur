import { TON_API_BASE } from '../config/index.js'

const NFT_ITEMS_PAGE = 100
const NFT_ITEMS_MAX_PAGES = 60

export async function resolveNftItemAddressTonApi(collectionAddress, tokenId) {
  const col = String(collectionAddress || '').trim()
  const target = String(tokenId ?? '').trim()
  if (!col || !target) return null
  let offset = 0
  for (let page = 0; page < NFT_ITEMS_MAX_PAGES; page++) {
    try {
      const res = await fetch(
        `${TON_API_BASE}/v2/nfts/collections/${encodeURIComponent(col)}/items?limit=${NFT_ITEMS_PAGE}&offset=${offset}`,
      )
      if (!res.ok) return null
      const data = await res.json()
      const items = Array.isArray(data?.nft_items) ? data.nft_items : []
      for (const it of items) {
        if (String(it?.index ?? '') === target && it?.address) {
          return String(it.address).trim()
        }
      }
      if (items.length < NFT_ITEMS_PAGE) break
      offset += NFT_ITEMS_PAGE
    } catch {
      return null
    }
  }
  return null
}

export async function fetchAccountEventsForMint(accountId) {
  const res = await fetch(
    `${TON_API_BASE}/v2/accounts/${encodeURIComponent(accountId)}/events?limit=100&subject_only=false`,
  )
  if (!res.ok) return null
  const data = await res.json()
  return Array.isArray(data?.events) ? data.events : []
}
