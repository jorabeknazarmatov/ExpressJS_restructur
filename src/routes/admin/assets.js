import { Router } from 'express'
import AdminAsset from '../../models/AdminAsset.js'
import { toAdminAsset } from '../../utils/formatters.js'
import { parsePageParams, parseSortParam } from '../../utils/pagination.js'
import { sanitizeUsername } from '../../utils/sanitize.js'
import { ensureValidAssetInput } from '../../services/assetService.js'

const router = Router()

router.get('/', async (req, res) => {
  const { search = '', status = '', sort = '-createdAt' } = req.query
  const { limit, skip } = parsePageParams(req)
  const query = {}

  if (status && status !== "All Asset's") {
    query.status = status
  }
  if (search) {
    const rx = new RegExp(String(search), 'i')
    query.$or = [{ title: rx }, { username: rx }]
  }

  const total = await AdminAsset.countDocuments(query)
  const rows = await AdminAsset.find(query).sort(parseSortParam(sort)).skip(skip).limit(limit)
  res.set('x-total-count', String(total))
  res.json(rows.map(toAdminAsset))
})

router.post('/', async (req, res) => {
  const { title, username, price, image, category, marketTab } = req.body
  ensureValidAssetInput({ title, username, category, marketTab })
  const doc = await AdminAsset.create({
    title: title.trim(),
    username: sanitizeUsername(username),
    price: price?.trim() || '0 TON',
    nft: image?.trim() || '/crystal-cube.jpg',
    category: category?.trim() || 'Collectibles',
    marketTab: marketTab === 'StarGifts' ? 'StarGifts' : 'Explore',
    status: 'Pending',
  })
  res.status(201).json(toAdminAsset(doc))
})

router.patch('/:id/status', async (req, res) => {
  const { status } = req.body
  const doc = await AdminAsset.findByIdAndUpdate(
    req.params.id,
    { status },
    { new: true, runValidators: true },
  )
  if (!doc) return res.status(404).json({ message: 'Asset not found' })
  res.json(toAdminAsset(doc))
})

export default router
