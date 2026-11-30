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

// Screen angle in degrees, clockwise from east, going from one [lat, lon] to another
function angle(a, b) {
  const east = (b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180)
  return Math.atan2(a[0] - b[0], east) * 180 / Math.PI
}

const ON_TRACK = 0.002 // degrees, about 200 m

// Which way a train at this position is facing, or null if it cannot be told.
// Follows the nearest piece of the leg's track. Away from that track (a replay,
// or the glide onto a new leg) it follows the movement since the last frame
export function headingAt(coords, position, previous) {
  let nearest = Infinity
  let along = null

  for (let i = 1; i < (coords?.length ?? 0); i++) {
    const [a, b] = [coords[i - 1], coords[i]]
    const [x, y] = [b[0] - a[0], b[1] - a[1]]
    const squared = x * x + y * y
    if (!squared) continue
    const t = Math.min(Math.max(((position[0] - a[0]) * x + (position[1] - a[1]) * y) / squared, 0), 1)
    const distance = Math.hypot(a[0] + x * t - position[0], a[1] + y * t - position[1])
    if (distance < nearest) {
      nearest = distance
      along = angle(a, b)
    }
  }

  if (nearest <= ON_TRACK) return along
  if (previous && (previous[0] !== position[0] || previous[1] !== position[1])) {
    return angle(previous, position)
  }
  return along
}

// The part of a line between two fractions of its length
export function between(coords, from, to) {
  let total = 0
  const along = coords.map((point, i) => {
    if (i) total += Math.hypot(point[0] - coords[i - 1][0], point[1] - coords[i - 1][1])
    return total
  })
  const inside = coords.filter((_, i) => along[i] > from * total && along[i] < to * total)
  return [pointAlong(coords, from), ...inside, pointAlong(coords, to)]
}

// How far through its current leg a train is now, or null if unknown
export function fractionOf(train, now) {
  if (train.isApproximate || train.receivedAt == null || !(train.legSeconds > 0)) return null
  const elapsed = train.legElapsedSeconds + (now - train.receivedAt) / 1000
  return Math.min(Math.max(elapsed / train.legSeconds, 0), 1)
}

// The way from the origin station to where the train is, for the replay
export function journeyPath(journey, train, now) {
  const current = journey?.legs.findIndex(
    leg => leg.from === train.legFromCrs && leg.to === train.legToCrs) ?? -1
  if (current < 0) return null

  const path = journey.legs.slice(0, current).flatMap(leg => leg.coordinates)
  const { coordinates } = journey.legs[current]
  const fraction = fractionOf(train, now)
  if (fraction != null) path.push(...between(coordinates, 0, fraction))
  else if (!path.length) path.push(coordinates[0])
  return path
}

// Replays in progress, by train
const replays = new Map()

export function startReplay(uid, path, delay, duration, now) {
  replays.set(uid, { path, start: now + delay, duration })
}

export function stopReplay(uid) {
  replays.delete(uid)
}

function withReplay(uid, position, now) {
  const replay = replays.get(uid)
  if (!replay) return position

  const k = (now - replay.start) / replay.duration
  if (k >= 1) {
    replays.delete(uid)
    return position
  }
  if (k <= 0) return replay.path[0]
  // Slow away from the origin, slow into the current position
  const eased = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k)
  return pointAlong([...replay.path, position], eased)
}

// What was last drawn for each train. Kept outside React because markers
// remount when selected
const drawn = new Map()
const LOAD_WAIT_MS = 5000
const JOINED = 0.01 // degrees, about 1 km

// Where the train is now, gliding rather than jumping when the data changes.
// coords: undefined while the track is loading, null if there is none
export function positionAt(train, coords, now) {
  const fraction = coords?.length > 1 ? fractionOf(train, now) : null
  const moving = fraction != null
  const leg = `${train.legFromCrs}-${train.legToCrs}`
  const update = `${train.receivedAt}|${train.lat}|${train.lon}|${leg}`

  let state = drawn.get(train.uid)

  // Next leg's track not here yet: wait where we are rather than jump twice
  if (state && coords === undefined && !train.isApproximate && train.receivedAt != null) {
    state.waiting ??= now
    if (now - state.waiting < LOAD_WAIT_MS) return withReplay(train.uid, state.at, now)
  }

  if (!state) {
    state = { update, leg, offset: 0, path: null, since: -Infinity }
    drawn.set(train.uid, state)
  } else if (state.update !== update) {
    const sameLeg = state.leg === leg
    const last = state.coords?.[state.coords.length - 1]
    state.offset = 0
    state.path = null
    state.since = now

    if (sameLeg && moving && state.fraction != null) {
      state.offset = state.fraction - fraction
    } else if (!sameLeg && moving && last
        && Math.hypot(last[0] - coords[0][0], last[1] - coords[0][1]) < JOINED) {
      // Onto the next leg: along the rest of the old track, then the new one
      state.path = [...between(state.coords, state.fraction, 1), ...between(coords, 0, fraction)]
    } else {
      state.path = [state.at]
    }
    state.update = update
    state.leg = leg
  }
  state.waiting = undefined

  const k = Math.min((now - state.since) / EASE_MS, 1)
  const shown = moving ? fraction + state.offset * (1 - k) : null
  let position = moving ? pointAlong(coords, shown) : [train.lat, train.lon]
  if (state.path && k < 1) position = pointAlong([...state.path, position], k)

  state.coords = moving ? coords : null
  state.fraction = shown
  state.at = position
  return withReplay(train.uid, position, now)
}

// One shared loop for every marker. Ten updates a second is enough for real
// movement; a replay gets every frame
const listeners = new Set()
let frame = null
let lastRun = 0

function loop(time) {
  frame = requestAnimationFrame(loop)
  if (!replays.size && time - lastRun < TICK_MS) return
  lastRun = time
  const now = performance.now()
  listeners.forEach(listener => listener(now))
}

export function onTick(fn) {
  listeners.add(fn)
  if (frame == null) frame = requestAnimationFrame(loop)
  return () => {
    listeners.delete(fn)
    if (!listeners.size) {
      cancelAnimationFrame(frame)
      frame = null
    }
  }
}
