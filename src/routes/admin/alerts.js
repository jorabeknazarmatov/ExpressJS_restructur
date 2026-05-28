import { Router } from 'express'
import AdminAlert from '../../models/AdminAlert.js'
import { toAdminAlert } from '../../utils/formatters.js'

const router = Router()

router.get('/', async (_req, res) => {
  const rows = await AdminAlert.find({}).sort({ createdAt: -1 }).limit(50)
  res.json(rows.map(toAdminAlert))
})

export default router
