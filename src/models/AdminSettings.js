import mongoose from 'mongoose'

const commonOpts = { timestamps: true, versionKey: false }

const settingsSchema = new mongoose.Schema(
  {
    platformFeePercent: { type: Number, default: 2 },
    feeReceiverWalletAddress: { type: String, default: '', trim: true },
    collectionAddress: { type: String, default: '', trim: true },
    /** In-app Stars collected from Stars-based marketplace checkout (not on-chain). */
    platformStarsAccrued: { type: Number, default: 0 },
    maxUploadMb: { type: Number, default: 500 },
    tonEnabled: { type: Boolean, default: true },
    maintenanceMode: { type: Boolean, default: false },
  },
  commonOpts,
)

export default mongoose.models.AdminSettings || mongoose.model('AdminSettings', settingsSchema)
