import mongoose from 'mongoose'

const commonOpts = { timestamps: true, versionKey: false }

const starsPaymentSchema = new mongoose.Schema(
  {
    telegramId: { type: Number, required: true, index: true },
    providerPaymentChargeId: { type: String, trim: true, index: true },
    telegramPaymentChargeId: { type: String, trim: true, unique: true, index: true },
    currency: { type: String, trim: true },
    totalAmount: { type: Number, required: true },
    payload: { type: String, trim: true },
    rawUpdate: { type: mongoose.Schema.Types.Mixed },
  },
  commonOpts,
)

export default mongoose.models.StarsPayment || mongoose.model('StarsPayment', starsPaymentSchema)
