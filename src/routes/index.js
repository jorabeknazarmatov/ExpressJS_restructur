import { Router } from 'express'
import AdminAsset from '../models/AdminAsset.js'
import { toAdminAsset } from '../utils/formatters.js'
import { parsePageParams, parseSortParam } from '../utils/pagination.js'
import adminRouter from './admin/index.js'
import userRouter from './user/index.js'
import telegramWebhookRouter from './telegram/webhook.js'

const router = Router()

router.get('/health', (_req, res) => {
  res.json({ ok: true, status: 'Proxy working' })
})

/** Legacy public NFT listing endpoint */
router.get('/nfts', async (req, res) => {
  const { search = '', category = "All Item's", sort = '-createdAt' } = req.query
  const { limit, skip } = parsePageParams(req)
  const query = { status: 'Active' }
  const andClauses = []

  if (category && category !== "All Item's") {
    query.category = category
  }
  if (search) {
    const rx = new RegExp(String(search), 'i')
    andClauses.push({ $or: [{ title: rx }, { username: rx }] })
  }
  if (andClauses.length) query.$and = andClauses

  const total = await AdminAsset.countDocuments(query)
  const assets = await AdminAsset.find(query).sort(parseSortParam(sort)).skip(skip).limit(limit)
  res.set('x-total-count', String(total))
  res.json(assets.map(toAdminAsset))
})

router.use('/admin', adminRouter)
router.use('/user', userRouter)
router.use('/telegram/webhook', telegramWebhookRouter)

export default router
