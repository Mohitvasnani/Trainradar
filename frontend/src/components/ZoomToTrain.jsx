import { useEffect } from 'react'
import { useMap, useMapEvents } from 'react-leaflet'

const ZOOM = 14

// On phones the train sheet covers the lower half, so aim above the middle
function centreFor(map, latlng, zoom) {
  if (window.innerWidth > 768) return latlng
  const shifted = map.project(latlng, zoom).add([0, map.getSize().y * 0.27])
  return map.unproject(shifted, zoom)
}

export default function ZoomToTrain({ train, follow, onStopFollow }) {
  const map = useMap()
  const uid = train?.uid
  const lat = train?.lat
  const lon = train?.lon

  // Dragging the map means the user wants to look elsewhere
  useMapEvents({ dragstart: () => onStopFollow() })

  useEffect(() => {
    if (!train) return
    map.flyTo(centreFor(map, [train.lat, train.lon], ZOOM), ZOOM, { duration: 1.2 })
    // Only when the selection changes, not on every position update
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!follow || lat == null) return
    const zoom = map.getZoom()
    map.panTo(centreFor(map, [lat, lon], zoom))
  }, [follow, lat, lon, map])

  return null
}
