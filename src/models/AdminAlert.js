import mongoose from 'mongoose'

const commonOpts = { timestamps: true, versionKey: false }

const alertSchema = new mongoose.Schema(
  {
    icon: { type: String, default: '/danger.svg' },
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, required: true, trim: true },
    timeBadge: { type: String, default: 'Now' },
  },
  commonOpts,
)

export default mongoose.models.AdminAlert || mongoose.model('AdminAlert', alertSchema)
