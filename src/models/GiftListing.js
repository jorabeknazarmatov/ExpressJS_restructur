import mongoose from 'mongoose'

const commonOpts = { timestamps: true, versionKey: false }

/**
 * P2P Telegram gift listings (regular gifts).
 * Payment: in-app Stars or TON (seller wallet).
 * Fulfillment: bot sendGift → gift appears on buyer's Telegram profile.
 */
const giftListingSchema = new mongoose.Schema(
  {
    sellerTelegramId: { type: Number, required: true, index: true },
    sellerUsername: { type: String, trim: true, default: '' },
    giftId: { type: String, required: true, trim: true },
    ownedGiftId: { type: String, trim: true, default: '' },
    giftKind: { type: String, enum: ['regular'], default: 'regular' },
    emoji: { type: String, default: '🎁' },
    label: { type: String, default: '', trim: true },
    telegramStarCost: { type: Number, default: 0 },
    /** `stars` — buyer pays GiftedForge Stars; `ton` — buyer pays seller + platform via TON wallet. */
    pricing: { type: String, enum: ['stars', 'ton'], default: 'stars', index: true },
    priceStars: { type: Number, default: 0, min: 0 },
    priceTon: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['Active', 'Processing', 'Sold', 'Cancelled'],
      default: 'Active',
      index: true,
    },
    buyerTelegramId: { type: Number },
    buyerUsername: { type: String, trim: true, default: '' },
    soldAt: { type: Date },
  },
  commonOpts,
)

giftListingSchema.index({ status: 1, createdAt: -1 })

export default mongoose.models.GiftListing || mongoose.model('GiftListing', giftListingSchema)
