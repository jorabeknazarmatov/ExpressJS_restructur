export function requestLogger(req, res, next) {
  req._rid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const start = Date.now()
  res.on('finish', () => {
    const duration = Date.now() - start
    console.log(
      `[${req._rid}] ${req.method} ${req.originalUrl} ${res.statusCode} (${duration}ms)`,
    )
  })
  next()
}
