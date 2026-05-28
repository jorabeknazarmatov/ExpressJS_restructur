import mongoose from 'mongoose'

const commonOpts = { timestamps: true, versionKey: false }

const txSchema = new mongoose.Schema(
  {
    icon: { type: String, default: '/box.svg' },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['Mint', 'Swap', 'Gift', 'Deposit', 'Withdraw'],
      required: true,
    },
    fromUser: { type: String, required: true, trim: true },
    toUser: { type: String, required: true, trim: true },
    amount: { type: String, required: true, trim: true },
    feeLabel: { type: String, default: '', trim: true },
    /** Optional link back to marketplace asset (e.g. offer rows). */
    assetId: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminAsset' },
    status: {
      type: String,
      enum: ['Pending', 'Accepted', 'Rejected', 'Cancelled'],
      default: 'Pending',
    },
  },
  commonOpts,
)

export default mongoose.models.AdminTransaction || mongoose.model('AdminTransaction', txSchema)
