import { useState, useEffect } from 'react'
import { API_BASE } from '../api/base'

// Track geometry for each leg a train is on, fetched once per leg.
// null means the server has no track for it.
const tracks = new Map()
const pending = new Set()

export function legKey(train) {
  return `${train.legFromCrs}/${train.legToCrs}`
}

export function useLegTracks(trains) {
  const [, setLoaded] = useState(0)

  useEffect(() => {
    trains.forEach(train => {
      if (train.isApproximate || !train.legFromCrs || !train.legToCrs) return
      const key = legKey(train)
      if (tracks.has(key) || pending.has(key)) return

      pending.add(key)
      fetch(`${API_BASE}/api/leg/${key}`)
        .then(res => {
          if (res.status === 404) return null
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return res.json()
        })
        .then(data => {
          tracks.set(key, data?.coordinates ?? null)
          setLoaded(n => n + 1)
        })
        .catch(() => {}) // tried again on the next update
        .finally(() => pending.delete(key))
    })
  }, [trains])

  return tracks
}
