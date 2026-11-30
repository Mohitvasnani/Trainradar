import { useEffect, useRef } from 'react'
import { useMap, useMapEvents } from 'react-leaflet'
import { journeyPath, positionAt, startReplay, stopReplay } from '../lib/motion'

const ZOOM = 14
const FOLLOW_MS = 1000
// Opening a train: show the route so far, replay it, then zoom to the train
const FIT_MS = 900
const REPLAY_MS = 10000

// On phones the train sheet covers the lower half, so aim above the middle
function centreFor(map, latlng, zoom) {
  if (window.innerWidth > 768) return latlng
  const shifted = map.project(latlng, zoom).add([0, map.getSize().y * 0.27])
  return map.unproject(shifted, zoom)
}

export default function ZoomToTrain({ train, track, journey, loading, follow, onStopFollow, scale }) {
  const map = useMap()
  const uid = train?.uid

  const opened = useRef(null)
  const zoomTimer = useRef(null)
  const replayEnds = useRef(0)
  // The latest train and track, for the zoom that happens after the replay
  const latest = useRef({ train, track })
  useEffect(() => { latest.current = { train, track } })

  // Dragging the map means the user wants to look elsewhere
  useMapEvents({
    dragstart: () => {
      clearTimeout(zoomTimer.current)
      onStopFollow()
    },
  })

  useEffect(() => () => {
    clearTimeout(zoomTimer.current)
    stopReplay(uid)
    opened.current = null
    replayEnds.current = 0
  }, [uid])

  // Once per selection, after the journey has arrived (or failed to)
  useEffect(() => {
    if (!train || loading || opened.current === uid) return
    opened.current = uid

    function zoomToTrain() {
      const { train, track } = latest.current
      const position = positionAt(train, track, performance.now())
      map.flyTo(centreFor(map, position, ZOOM), ZOOM, { duration: 1.2 })
    }

    const path = journeyPath(journey, train, performance.now())
    if (!path) {
      zoomToTrain()
      return
    }

    // Leave room for the panels: at the sides on desktop, below on phones
    const size = map.getSize()
    const phone = window.innerWidth <= 768
    const side = phone ? 30 : Math.min(420 * scale, size.x * 0.32)
    map.flyToBounds([...path, [train.lat, train.lon]], {
      paddingTopLeft: [side, 90 * scale],
      paddingBottomRight: [side, phone ? size.y * 0.55 : 110 * scale],
      maxZoom: ZOOM,
      duration: FIT_MS / 1000,
    })
    startReplay(uid, path, FIT_MS, REPLAY_MS, performance.now())
    replayEnds.current = performance.now() + FIT_MS + REPLAY_MS
    zoomTimer.current = setTimeout(zoomToTrain, FIT_MS + REPLAY_MS + 300)
  }, [uid, loading]) // eslint-disable-line react-hooks/exhaustive-deps

  // Pan once a second, taking a second, so the map glides with the marker.
  // Not every frame: each pan also recounts the trains in view
  useEffect(() => {
    if (!follow || !train || train.lat == null) return
    const timer = setInterval(() => {
      if (performance.now() < replayEnds.current + 1500) return // opening shot
      const position = positionAt(train, track, performance.now())
      map.panTo(centreFor(map, position, map.getZoom()), { duration: 1, easeLinearity: 1 })
    }, FOLLOW_MS)
    return () => clearInterval(timer)
  }, [follow, train, track, map])

  return null
}
