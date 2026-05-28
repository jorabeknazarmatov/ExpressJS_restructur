import mongoose from 'mongoose'

const commonOpts = { timestamps: true, versionKey: false }

const staffSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true },
    username: { type: String, required: true, trim: true },
    /** Linked when the user has opened GiftedForge (AdminUser row exists). */
    telegramId: { type: Number, index: true },
    roles: { type: [String], default: ['support'] },
    online: { type: Boolean, default: false },
  },
  commonOpts,
)

export default mongoose.models.AdminStaff || mongoose.model('AdminStaff', staffSchema)
