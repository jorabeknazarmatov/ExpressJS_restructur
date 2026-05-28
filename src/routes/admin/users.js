import { Router } from 'express'
import AdminUser from '../../models/AdminUser.js'
import { toAdminUser } from '../../utils/formatters.js'
import { parsePageParams, parseSortParam } from '../../utils/pagination.js'
import { sanitizeUsername } from '../../utils/sanitize.js'

const router = Router()

router.get('/', async (req, res) => {
  const { search = '', status = '', sort = '-createdAt' } = req.query
  const { limit, skip } = parsePageParams(req)
  const query = {}

  if (status && status !== "All User's") {
    query.status = status
  }
  if (search) {
    const rx = new RegExp(String(search), 'i')
    query.$or = [{ name: rx }, { email: rx }, { username: rx }, { walletAddress: rx }]
  }

  const total = await AdminUser.countDocuments(query)
  const rows = await AdminUser.find(query).sort(parseSortParam(sort)).skip(skip).limit(limit)
  res.set('x-total-count', String(total))
  console.log(`[${req._rid}] admin-users total=${total} returned=${rows.length}`)
  res.json(rows.map(toAdminUser))
})

router.post('/', async (req, res) => {
  const { name, email, username, walletAddress } = req.body
  if (!name?.trim()) return res.status(400).json({ message: 'name is required' })

  const doc = await AdminUser.create({
    name: name.trim(),
    email: email?.trim() || undefined,
    username: username?.trim() ? sanitizeUsername(username) : undefined,
    walletAddress: walletAddress?.trim() || undefined,
    walletCount: walletAddress?.trim() ? 1 : 0,
  })

  res.status(201).json(toAdminUser(doc))
})

router.patch('/:id/status', async (req, res) => {
  const { status } = req.body
  const doc = await AdminUser.findByIdAndUpdate(
    req.params.id,
    { status },
    { new: true, runValidators: true },
  )
  if (!doc) return res.status(404).json({ message: 'User not found' })
  res.json(toAdminUser(doc))
})

export default router
