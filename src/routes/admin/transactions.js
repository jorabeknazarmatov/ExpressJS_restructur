import { Router } from 'express'
import AdminTransaction from '../../models/AdminTransaction.js'
import { toAdminTx } from '../../utils/formatters.js'
import { parsePageParams, parseSortParam } from '../../utils/pagination.js'

const router = Router()

router.get('/', async (req, res) => {
  const { search = '', type = '', sort = '-createdAt' } = req.query
  const { limit, skip } = parsePageParams(req)
  const query = {}
  if (type && type !== 'All') query.type = type
  if (search) {
    const rx = new RegExp(String(search), 'i')
    query.$or = [{ name: rx }, { fromUser: rx }, { toUser: rx }]
  }

  const total = await AdminTransaction.countDocuments(query)
  const rows = await AdminTransaction.find(query)
    .sort(parseSortParam(sort))
    .skip(skip)
    .limit(limit)
  res.set('x-total-count', String(total))
  res.json(rows.map(toAdminTx))
})

export default router
