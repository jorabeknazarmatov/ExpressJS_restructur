import { Router } from 'express'
import PendingMint from '../../models/PendingMint.js'
import { createPendingMintPayload, reconcilePendingMint } from '../../services/mintService.js'

const router = Router()

router.post('/', async (req, res) => {
  const payload = createPendingMintPayload(req.body || {})
  const pending = await PendingMint.findOneAndUpdate(
    { clientMintId: payload.clientMintId },
    { $set: payload },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )
  const result = await reconcilePendingMint(pending)
  if (!result.ok) {
    return res.status(202).json({
      ok: false,
      message: 'Mint transaction not confirmed on-chain yet. Sync is pending.',
      state: result.state,
      reason: result.reason,
      clientMintId: pending.clientMintId,
    })
  }
  return res.status(201).json({
    ok: true,
    message: 'NFT minted and listed successfully.',
    state: 'saved',
    clientMintId: pending.clientMintId,
    asset: result.asset,
  })
})

router.post('/pending', async (req, res) => {
  const payload = createPendingMintPayload(req.body || {})
  const pending = await PendingMint.findOneAndUpdate(
    { clientMintId: payload.clientMintId },
    { $set: payload },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )
  console.log(`[${req._rid}] mint-pending created clientMintId=${pending.clientMintId}`)
  return res.status(201).json({ ok: true, clientMintId: pending.clientMintId, status: pending.status })
})

router.post('/resume', async (req, res) => {
  const clientMintId = String(req.body?.clientMintId || '').trim()
  if (!clientMintId) return res.status(400).json({ message: 'clientMintId is required' })

  const pending = await PendingMint.findOne({ clientMintId })
  if (!pending) return res.status(404).json({ message: 'Pending mint not found' })

  if (req.body?.txRef && !pending.txRef) {
    pending.txRef = String(req.body.txRef).trim()
    await pending.save()
  }

  const result = await reconcilePendingMint(pending)
  if (!result.ok) {
    return res.status(202).json({
      ok: false,
      clientMintId,
      status: pending.status,
      state: result.state,
      reason: result.reason,
    })
  }

  return res.json({
    ok: true,
    clientMintId,
    status: 'saved',
    state: 'saved',
    asset: result.asset,
  })
})

export default router
