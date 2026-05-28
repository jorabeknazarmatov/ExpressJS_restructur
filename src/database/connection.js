import mongoose from 'mongoose'
import { MONGODB_URI } from '../config/index.js'

let mongoConnectPromise = null
let bootstrapOwnersDone = false
let menuButtonSet = false

export async function connectMongo() {
  if (mongoose.connection.readyState === 1) return

  if (!mongoConnectPromise) {
    mongoConnectPromise = mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 15000,
      family: 4,
    })
  }
  await mongoConnectPromise
}

export function isBootstrapOwnersDone() {
  return bootstrapOwnersDone
}

export function setBootstrapOwnersDone(val) {
  bootstrapOwnersDone = val
}

export function isMenuButtonSet() {
  return menuButtonSet
}

export function setMenuButtonSet(val) {
  menuButtonSet = val
}
