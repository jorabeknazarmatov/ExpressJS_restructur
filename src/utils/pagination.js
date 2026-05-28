export function parsePageParams(req) {
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1)
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50),
  )
  const skip = (page - 1) * limit
  return { page, limit, skip }
}

export function parseSortParam(sortRaw) {
  const raw = String(sortRaw || '-createdAt')
  if (raw.startsWith('-')) return { [raw.slice(1)]: -1 }
  return { [raw]: 1 }
}
