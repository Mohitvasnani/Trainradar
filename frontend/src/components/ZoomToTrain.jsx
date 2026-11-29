import { useEffect } from 'react'
import { useMap, useMapEvents } from 'react-leaflet'
import { positionAt } from '../lib/motion'

const ZOOM = 14
const FOLLOW_MS = 1000

// On phones the train sheet covers the lower half, so aim above the middle
function centreFor(map, latlng, zoom) {
  if (window.innerWidth > 768) return latlng
  const shifted = map.project(latlng, zoom).add([0, map.getSize().y * 0.27])
  return map.unproject(shifted, zoom)
}

export default function ZoomToTrain({ train, track, follow, onStopFollow }) {
  const map = useMap()
  const uid = train?.uid

  // Dragging the map means the user wants to look elsewhere
  useMapEvents({ dragstart: () => onStopFollow() })

  useEffect(() => {
    if (!train) return
    map.flyTo(centreFor(map, [train.lat, train.lon], ZOOM), ZOOM, { duration: 1.2 })
    // Only when the selection changes, not on every position update
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps

  // Pan once a second, taking a second, so the map glides with the marker.
  // Not every frame: each pan also recounts the trains in view
  useEffect(() => {
    if (!follow || !train || train.lat == null) return
    const timer = setInterval(() => {
      const position = positionAt(train, track, performance.now())
      map.panTo(centreFor(map, position, map.getZoom()), { duration: 1, easeLinearity: 1 })
    }, FOLLOW_MS)
    return () => clearInterval(timer)
  }, [follow, train, track, map])

  return null
}
