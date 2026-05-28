import { toAdminAsset } from '../utils/formatters.js'
import { sanitizeUsername } from '../utils/sanitize.js'
import { ASSET_CATEGORIES, MARKET_TABS } from '../config/index.js'

export function ensureValidAssetInput({ title, username, category, marketTab }) {
  if (!title?.trim() || !username?.trim()) {
    const err = new Error('title and username are required')
    err.statusCode = 400
    throw err
  }
  if (category && !ASSET_CATEGORIES.has(category.trim())) {
    const err = new Error('category must be one of: 3D Art, Collectibles, Gaming')
    err.statusCode = 400
    throw err
  }
  if (marketTab && !MARKET_TABS.has(marketTab)) {
    const err = new Error('marketTab must be Explore or StarGifts')
    err.statusCode = 400
    throw err
  }
}

export function enrichAssetForViewer(doc, userRow, handles) {
  const base = toAdminAsset(doc)
  const viewerOwned =
    !!userRow?._id && !!doc.ownerUserId && String(doc.ownerUserId) === String(userRow._id)
  const listingUsername = sanitizeUsername(doc.username || '').toLowerCase()
  const isYourListing = handles.some(
    (h) => sanitizeUsername(h).toLowerCase() === listingUsername,
  )
  let ownershipLabel
  if (viewerOwned) {
    ownershipLabel = doc.status === 'Active' && isYourListing ? 'Your listing' : 'Owned'
  }
  return { ...base, viewerOwned, ownershipLabel }
}
