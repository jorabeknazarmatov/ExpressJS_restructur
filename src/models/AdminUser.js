import mongoose from 'mongoose'

const commonOpts = { timestamps: true, versionKey: false }

const userSchema = new mongoose.Schema(
  {
    telegramId: { type: Number, unique: true, sparse: true, index: true },
    img: { type: String, default: '/white-man.jpg' },
    name: { type: String, required: true, trim: true },
    walletCount: { type: Number, default: 0 },
    balanceLabel: { type: String, default: '$0' },
    stars: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Active', 'Flagged', 'Suspended', 'Banned'],
      default: 'Active',
    },
    email: { type: String, trim: true },
    username: { type: String, trim: true },
    walletAddress: { type: String, trim: true },
    referralCode: { type: String, trim: true, unique: true, sparse: true, index: true },
    referredByCode: { type: String, trim: true },
    referralCount: { type: Number, default: 0 },
    referralEarnedUsd: { type: Number, default: 0 },
    referralPendingUsd: { type: Number, default: 0 },
  },
  commonOpts,
)

export default mongoose.models.AdminUser || mongoose.model('AdminUser', userSchema)
