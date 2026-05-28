import { Router } from 'express'
import AdminUser from '../../models/AdminUser.js'
import AdminAsset from '../../models/AdminAsset.js'
import AdminTransaction from '../../models/AdminTransaction.js'
import AdminSettings from '../../models/AdminSettings.js'

const router = Router()

router.get('/', async (_req, res) => {
  const now = Date.now()
  const day = 24 * 60 * 60 * 1000
  const [
    totalUsers,
    activeListings,
    pendingListings,
    txRows,
    settings,
    usersLast24h,
    usersPrev24h,
  ] = await Promise.all([
    AdminUser.countDocuments(),
    AdminAsset.countDocuments({ status: 'Active' }),
    AdminAsset.countDocuments({ status: 'Pending' }),
    AdminTransaction.find({}, { amount: 1 }),
    AdminSettings.findOne(),
    AdminUser.countDocuments({ createdAt: { $gte: new Date(now - day) } }),
    AdminUser.countDocuments({
      createdAt: { $gte: new Date(now - day * 2), $lt: new Date(now - day) },
    }),
  ])

  const totalTon = txRows.reduce((sum, row) => {
    const n = parseFloat(String(row.amount || '0').replace(/[^\d.]/g, ''))
    return sum + (Number.isFinite(n) ? n : 0)
  }, 0)
  const fee = settings?.platformFeePercent ?? 2
  const feeTon = totalTon * (fee / 100)
  const deltaBase = usersPrev24h || 1
  const deltaPct = ((usersLast24h - usersPrev24h) / deltaBase) * 100

  res.json({
    totalUsers,
    usersDelta24h: `${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}% (24h)`,
    totalVolumeUsd: `${totalTon.toFixed(2)} TON`,
    volumeSubtitle: `${txRows.length} tx`,
    revenueUsd: `${feeTon.toFixed(3)} TON`,
    revenueSubtitle: `Fee ${fee}%`,
    activeListings,
    pendingListings,
  })
})

export default router
