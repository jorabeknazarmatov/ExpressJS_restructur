import PendingMint from '../models/PendingMint.js'
import { reconcilePendingMint } from '../services/mintService.js'

let pendingMintJobRunning = false

export async function runPendingMintSyncJob() {
  if (pendingMintJobRunning) return
  pendingMintJobRunning = true
  try {
    const pendings = await PendingMint.find({ status: { $in: ['pending', 'confirmed'] } })
      .sort({ createdAt: 1 })
      .limit(25)
    for (const pending of pendings) {
      await reconcilePendingMint(pending)
    }
  } catch (err) {
    console.error('[mint-sync-job]', err?.message || err)
  } finally {
    pendingMintJobRunning = false
  }
}
