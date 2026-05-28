import { Router } from 'express'
import AdminAsset from '../../models/AdminAsset.js'
import AdminTransaction from '../../models/AdminTransaction.js'
import AdminSettings from '../../models/AdminSettings.js'
import { toAdminTx } from '../../utils/formatters.js'
import { ensureUserReferralCode } from '../../utils/referral.js'
import {
  findPanelUser,
  listingHandlesForUser,
  buildUserCollectionQuery,
} from '../../services/userService.js'
import { enrichAssetForViewer } from '../../services/assetService.js'

const router = Router()

router.get('/platform-settings', async (_req, res) => {
  let settings = await AdminSettings.findOne()
  if (!settings) settings = await AdminSettings.create({})
  res.json({
    platformFeePercent: Number(settings.platformFeePercent) || 0,
    feeReceiverWalletAddress: String(settings.feeReceiverWalletAddress || '').trim(),
    collectionAddress: String(settings.collectionAddress || '').trim(),
  })
})

router.get('/home', async (req, res) => {
  const { username = '', telegramId = '', walletAddress = '' } = req.query
  const userRow = await findPanelUser(username, telegramId, walletAddress)
  const handles = listingHandlesForUser(userRow, username)

  const mineCollection = buildUserCollectionQuery(userRow, handles)
  const mineActive =
    handles.length > 0
      ? { username: { $in: handles }, status: 'Active' }
      : userRow?._id
        ? { ownerUserId: userRow._id, status: 'Active' }
        : null

  const [nftsOwned, activeListings, myCollectionDocs, recentTx] = await Promise.all([
    mineCollection ? AdminAsset.countDocuments(mineCollection) : 0,
    mineActive ? AdminAsset.countDocuments(mineActive) : 0,
    mineCollection ? AdminAsset.find(mineCollection).sort({ createdAt: -1 }).limit(200) : [],
    AdminTransaction.find({}).sort({ createdAt: -1 }).limit(10),
  ])

  res.json({
    stats: {
      nftsOwned,
      activeListings,
      stars: userRow?.stars ?? 0,
    },
    collection: myCollectionDocs.map((doc) => enrichAssetForViewer(doc, userRow, handles)),
    recentActivity: recentTx.map(toAdminTx),
  })
})

router.get('/profile', async (req, res) => {
  const { username = '', telegramId = '', walletAddress = '' } = req.query
  const userRow = await findPanelUser(username, telegramId, walletAddress)
  if (userRow) await ensureUserReferralCode(userRow)
  const handles = listingHandlesForUser(userRow, username)

  const mineCollection = buildUserCollectionQuery(userRow, handles)
  const [owned, listings] = await Promise.all([
    mineCollection ? AdminAsset.countDocuments(mineCollection) : 0,
    handles.length
      ? AdminAsset.countDocuments({ username: { $in: handles }, status: 'Active' })
      : userRow?._id
        ? AdminAsset.countDocuments({ ownerUserId: userRow._id, status: 'Active' })
        : 0,
  ])

  res.json({
    nftsOwned: owned,
    activeListings: listings,
    stars: userRow?.stars ?? 0,
    referralCode: userRow?.referralCode || '',
    referral: {
      totalEarnedUsd: Number(userRow?.referralEarnedUsd) || 0,
      referrals: Number(userRow?.referralCount) || 0,
      pendingUsd: Number(userRow?.referralPendingUsd) || 0,
    },
  })
})

export default router
