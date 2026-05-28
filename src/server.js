import { fileURLToPath } from 'node:url'
import app from './app.js'
import { PORT, MONGODB_URI, TELEGRAM_BOT_TOKEN } from './config/index.js'
import {
  connectMongo,
  isBootstrapOwnersDone,
  setBootstrapOwnersDone,
  isMenuButtonSet,
  setMenuButtonSet,
} from './database/connection.js'
import { ensureBootstrapOwnerStaff, ensureTelegramMenuButton } from './services/adminService.js'
import { runPendingMintSyncJob } from './jobs/pendingMintSync.js'

if (!MONGODB_URI) {
  throw new Error('MONGODB_URI is required in environment')
}

async function ensureMongo() {
  await connectMongo()

  if (!isBootstrapOwnersDone()) {
    setBootstrapOwnersDone(true)
    try {
      await ensureBootstrapOwnerStaff()
    } catch (err) {
      console.error('[bootstrap-owner]', err?.message || err)
    }
  }

  if (!isMenuButtonSet()) {
    setMenuButtonSet(true)
    void ensureTelegramMenuButton()
  }
}

/** Vercel serverless entrypoint */
export default async function handler(req, res) {
  await ensureMongo()
  void runPendingMintSyncJob()
  return app(req, res)
}

// Local Node / PM2 server entrypoint
const scriptPath = fileURLToPath(import.meta.url)
const entryPath =
  process.argv[1]
    ? process.argv[1].startsWith('/')
      ? process.argv[1]
      : fileURLToPath(new URL(process.argv[1], 'file://' + process.cwd() + '/'))
    : null

const isPm2 =
  process.env.PM2_HOME ||
  process.env.PM2_ID !== undefined ||
  (entryPath && entryPath.includes('ProcessContainerFork'))
const isDirectRun =
  isPm2 || entryPath === scriptPath || (process.argv[1] && scriptPath.endsWith(process.argv[1]))

if (isDirectRun) {
  console.log('Starting Admin API (Direct/PM2)...')
  console.log('MONGODB_URI length:', MONGODB_URI?.length || 0)
  const botIdHint = TELEGRAM_BOT_TOKEN?.includes(':')
    ? TELEGRAM_BOT_TOKEN.split(':')[0]
    : 'not-set'
  console.log('TELEGRAM_BOT_TOKEN botId:', botIdHint)

  ensureMongo()
    .then(() => {
      console.log('MongoDB connected successfully')
      setInterval(() => {
        void runPendingMintSyncJob()
      }, 30000)
      app.listen(PORT, () => {
        console.log(`Admin API listening on :${PORT}`)
      })
    })
    .catch((err) => {
      console.error('Failed to start API', {
        name: err?.name,
        message: err?.message,
        code: err?.code,
      })
      process.exit(1)
    })
}
