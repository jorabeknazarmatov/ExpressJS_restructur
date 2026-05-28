import { Router } from 'express'
import AdminUser from '../../models/AdminUser.js'
import { adminAuthMiddleware } from '../../middlewares/adminAuth.js'
import { resolveAdminAccess } from '../../services/adminService.js'
import dashboardRouter from './dashboard.js'
import usersRouter from './users.js'
import assetsRouter from './assets.js'
import transactionsRouter from './transactions.js'
import staffRouter from './staff.js'
import settingsRouter from './settings.js'
import alertsRouter from './alerts.js'

const router = Router()

router.use(adminAuthMiddleware)

router.get('/health', async (_req, res) => {
  const users = await AdminUser.countDocuments()
  res.json({ ok: true, users })
})

/** Mini App admin gate: staff added in Control → Admins (MongoDB). */
router.post('/access-check', async (req, res) => {
  const result = await resolveAdminAccess(req.body?.telegramId, req.body?.username)
  res.json(result)
})

router.use('/dashboard', dashboardRouter)
router.use('/users', usersRouter)
router.use('/assets', assetsRouter)
router.use('/transactions', transactionsRouter)
router.use('/staff', staffRouter)
router.use('/settings', settingsRouter)
router.use('/alerts', alertsRouter)

export default router
