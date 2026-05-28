import mongoose from 'mongoose'

const commonOpts = { timestamps: true, versionKey: false }

const pendingMintSchema = new mongoose.Schema(
  {
    clientMintId: { type: String, required: true, unique: true, index: true },
    walletAddress: { type: String, required: true, trim: true },
    collectionAddress: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    image: { type: String, trim: true },
    metadataUrl: { type: String, trim: true },
    category: { type: String, default: 'Collectibles' },
    marketTab: { type: String, default: 'Explore' },
    priceTon: { type: Number, required: true },
    txRef: { type: String, trim: true },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'saved', 'failed'],
      default: 'pending',
    },
    telegramId: { type: Number },
    firstName: { type: String, trim: true },
    lastName: { type: String, trim: true },
    username: { type: String, trim: true },
    photoUrl: { type: String, trim: true },
    languageCode: { type: String, trim: true },
    walletType: { type: String, enum: ['TON', 'EVM'] },
    tokenId: { type: String, trim: true },
    assetId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminAsset' },
    verifyError: { type: String, trim: true },
    lastCheckedAt: { type: Date },
  },
  commonOpts,
)

export default mongoose.models.PendingMint || mongoose.model('PendingMint', pendingMintSchema)
