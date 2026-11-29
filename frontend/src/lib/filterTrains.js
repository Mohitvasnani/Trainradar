// A single search box that still covers the old From / To / text fields.
// "liverpool to leeds" means: calls at (or starts at) Liverpool, ends at Leeds.

function has(value, query) {
  return (value || '').toLowerCase().includes(query)
}

function callsAt(train, query) {
  return has(train.origin, query) || (train.callingPoints || []).some(p => has(p, query))
}

function matchesQuery(train, raw) {
  const query = raw.trim().toLowerCase()
  if (!query) return true

  const journey = query.match(/^(.*?)(?:^|\s)(?:to|→)\s+(.+)$/)
  if (journey) {
    const from = journey[1].trim()
    const to = journey[2].trim()
    return (!from || callsAt(train, from)) && has(train.destination, to)
  }

  return (
    has(train.headcode, query) ||
    has(train.uid, query) ||
    has(train.operator, query) ||
    has(train.destination, query) ||
    callsAt(train, query)
  )
}

export function filterTrains(trains, { query, delayedOnly, operator }) {
  return trains.filter(train =>
    matchesQuery(train, query) &&
    (!delayedOnly || train.latenessMinutes > 0) &&
    (!operator || train.operator === operator))
}
