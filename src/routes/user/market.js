import { Router } from 'express'
import AdminAsset from '../../models/AdminAsset.js'
import { toAdminAsset } from '../../utils/formatters.js'
import { parsePageParams, parseSortParam } from '../../utils/pagination.js'
import { sanitizeUsername } from '../../utils/sanitize.js'

const router = Router()

router.get('/', async (req, res) => {
  const {
    search = '',
    category = "All Item's",
    tab = 'Explore',
    username = '',
    sort = '-createdAt',
  } = req.query
  const { limit, skip } = parsePageParams(req)
  const query = { status: 'Active' }
  const andClauses = []

  if (tab === 'StarGifts') {
    query.marketTab = 'StarGifts'
  } else if (tab === "My Listing's") {
    query.username = sanitizeUsername(username)
  } else {
    andClauses.push({
      $or: [{ marketTab: 'Explore' }, { marketTab: { $exists: false } }, { marketTab: null }],
    })
  }

  if (category && category !== "All Item's") {
    query.category = category
  }
  if (search) {
    const rx = new RegExp(String(search), 'i')
    andClauses.push({ $or: [{ title: rx }, { username: rx }] })
  }
  if (andClauses.length) {
    query.$and = andClauses
  }

  const total = await AdminAsset.countDocuments(query)
  const assets = await AdminAsset.find(query).sort(parseSortParam(sort)).skip(skip).limit(limit)
  res.set('x-total-count', String(total))
  res.json(assets.map(toAdminAsset))
})

export default router
