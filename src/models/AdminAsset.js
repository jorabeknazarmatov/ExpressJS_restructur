import mongoose from 'mongoose'

const commonOpts = { timestamps: true, versionKey: false }

const assetSchema = new mongoose.Schema(
  {
    nft: { type: String, default: '/crystal-cube.jpg' },
    title: { type: String, required: true, trim: true },
    username: { type: String, required: true, trim: true },
    tokenId: { type: String, trim: true, index: true },
    /** TEP-62 NFT item contract — resolved via TonAPI after mint when possible */
    nftItemAddress: { type: String, trim: true },
    collectionAddress: { type: String, trim: true },
    metadataUrl: { type: String, trim: true },
    category: { type: String, default: 'Collectibles', trim: true },
    marketTab: { type: String, enum: ['Explore', 'StarGifts'], default: 'Explore' },
    price: { type: String, default: '0 TON', trim: true },
    status: {
      type: String,
      enum: ['Active', 'Pending', 'Owned', 'Removed', 'Flagged'],
      default: 'Pending',
    },
    ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser' },
  },
  commonOpts,
)

export default mongoose.models.AdminAsset || mongoose.model('AdminAsset', assetSchema)
