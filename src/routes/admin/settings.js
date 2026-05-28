import { Router } from 'express'
import AdminSettings from '../../models/AdminSettings.js'

const router = Router()

function settingsPayload(settings) {
  return {
    platformFeePercent: settings.platformFeePercent,
    feeReceiverWalletAddress: settings.feeReceiverWalletAddress || '',
    collectionAddress: settings.collectionAddress || '',
    platformStarsAccrued: Number(settings.platformStarsAccrued) || 0,
    maxUploadMb: settings.maxUploadMb,
    tonEnabled: settings.tonEnabled,
    maintenanceMode: settings.maintenanceMode,
  }
}

router.get('/', async (_req, res) => {
  let settings = await AdminSettings.findOne()
  if (!settings) settings = await AdminSettings.create({})
  res.json(settingsPayload(settings))
})

router.patch('/', async (req, res) => {
  let settings = await AdminSettings.findOne()
  if (!settings) settings = await AdminSettings.create({})

  const allowed = [
    'platformFeePercent',
    'feeReceiverWalletAddress',
    'collectionAddress',
    'maxUploadMb',
    'tonEnabled',
    'maintenanceMode',
  ]
  const patch = {}
  for (const key of allowed) {
    if (key in req.body) patch[key] = req.body[key]
  }

  Object.assign(settings, patch)
  await settings.save()
  res.json(settingsPayload(settings))
})

export default router
