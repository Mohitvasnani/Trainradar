// Works out where a train should be drawn between server updates.

const EASE_MS = 1500
const TICK_MS = 100

// Same measure as the backend (flat lon/lat distance along the line), so the
// animated position agrees with the server's at every refresh
export function pointAlong(coords, fraction) {
  const lengths = []
  let total = 0
  for (let i = 1; i < coords.length; i++) {
    const d = Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1])
    lengths.push(d)
    total += d
  }

  let left = Math.min(Math.max(fraction, 0), 1) * total
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) {
      const t = left / lengths[i]
      const [a, b] = [coords[i], coords[i + 1]]
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    }
    left -= lengths[i]
  }
  return coords[coords.length - 1]
}

// What was last drawn for each train. Kept outside React because markers
// remount when selected
const drawn = new Map()

export function positionAt(train, coords, now) {
  const canMove = coords?.length > 1 && !train.isApproximate
    && train.receivedAt != null && train.legSeconds > 0
  if (!canMove) {
    drawn.delete(train.uid)
    return [train.lat, train.lon]
  }

  const elapsed = train.legElapsedSeconds + (now - train.receivedAt) / 1000
  const target = Math.min(Math.max(elapsed / train.legSeconds, 0), 1)
  const leg = `${train.legFromCrs}-${train.legToCrs}`

  let state = drawn.get(train.uid)
  if (!state || state.leg !== leg) {
    state = { leg, receivedAt: train.receivedAt, shown: target, offset: 0, since: now }
    drawn.set(train.uid, state)
  } else if (state.receivedAt !== train.receivedAt) {
    // New estimate for the same leg: slide to it along the track
    state.offset = state.shown - target
    state.since = now
    state.receivedAt = train.receivedAt
  }

  const fade = Math.max(0, 1 - (now - state.since) / EASE_MS)
  state.shown = target + state.offset * fade
  return pointAlong(coords, state.shown)
}

// One shared timer for every marker
const listeners = new Set()
let timer = null

export function onTick(fn) {
  listeners.add(fn)
  if (!timer) {
    timer = setInterval(() => {
      const now = performance.now()
      listeners.forEach(listener => listener(now))
    }, TICK_MS)
  }
  return () => {
    listeners.delete(fn)
    if (!listeners.size) {
      clearInterval(timer)
      timer = null
    }
  }
}
