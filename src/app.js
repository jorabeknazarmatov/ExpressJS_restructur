import express from 'express'
import cors from 'cors'
import { CLIENT_ORIGINS } from './config/index.js'
import { requestLogger } from './middlewares/requestLogger.js'
import apiRouter from './routes/index.js'

const app = express()

console.log('CORS Allowed Origins:', CLIENT_ORIGINS)

app.use(
  cors({
    origin(origin, callback) {
      const normalizedOrigin = origin?.replace(/\/+$/, '')
      console.log(
        `[CORS Check] Origin: ${origin} | Allowed: ${CLIENT_ORIGINS.includes(normalizedOrigin)}`,
      )
      if (!origin || CLIENT_ORIGINS.includes(normalizedOrigin)) {
        return callback(null, true)
      }
      return callback(
        new Error(
          `CORS blocked for origin: ${origin}. Allowed: ${CLIENT_ORIGINS.join(', ')}`,
        ),
      )
    },
    credentials: false,
  }),
)

app.use(express.json())
app.use(requestLogger)

app.use('/api', apiRouter)

app.use((err, _req, res, _next) => {
  console.error(`[${_req._rid || 'no-rid'}]`, err)
  const statusCode =
    err?.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500
  res.status(statusCode).json({
    code: err.code || (statusCode === 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR'),
    message: err?.message || 'Internal server error',
    status: err.userStatus,
  })
})

app.use((req, res) => {
  console.log(`[404] ${req.method} ${req.originalUrl} - No route matched`)
  res.status(404).json({
    message: `Route ${req.method} ${req.originalUrl} not found`,
    path: req.originalUrl,
  })
})

export default app
