import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Marker, Tooltip } from 'react-leaflet'
import L from 'leaflet'
import { headingAt, onTick, positionAt } from '../lib/motion'
import { latenessInfo } from '../lib/status'
import '../css/TrainMarker.css'

// Points right at 0 degrees, with the centre of the box as the train
const ARROW = 'M12 0 L-9 -10 L-4 0 L-9 10 Z'

// An approximate position has no known track, so no direction: dashed ring.
// A plain dot stands in until the track has loaded
function iconFor({ colour, selected, approximate, directed, size, box }) {
  let shape = `<path d="${ARROW}" fill="${colour}"/>`
  if (approximate) {
    shape = `<circle r="7" fill="none" stroke="${colour}" stroke-width="2" stroke-dasharray="3 3"/>`
  } else if (!directed) {
    shape = `<circle r="7" fill="${colour}"/>`
  }

  const pulse = selected ? `<span class="train-pulse" style="border-color:${colour}"></span>` : ''

  return L.divIcon({
    className: 'train-marker',
    html: `${pulse}<svg viewBox="-14 -14 28 28" width="${size}" height="${size}">${shape}</svg>`,
    iconSize: [box, box],
    iconAnchor: [box / 2, box / 2],
  })
}

export default function TrainMarker({ train, track, selected, colours, size, scale, onSelect }) {
  const marker = useRef(null)
  const heading = useRef(null)
  const last = useRef(null)
  // Never changes, so React does not snap the marker back on re-render.
  // All movement goes through setLatLng below.
  const [start] = useState(() => [train.lat, train.lon])

  const status = latenessInfo(train.latenessMinutes)
  const colour = colours[status.key]
  const approximate = Boolean(train.isApproximate)
  const directed = !approximate && track?.length > 1

  // The selected train stays easy to find however far out the map is.
  // The clickable box never gets too small to hit
  const drawSize = selected ? Math.max(size * 1.45, 24 * scale) : size
  const box = Math.max(drawSize, 18 * scale)

  // Kept stable so Leaflet does not rebuild the element on every update
  const icon = useMemo(
    () => iconFor({ colour, selected, approximate, directed, size: drawSize, box }),
    [colour, selected, approximate, directed, drawSize, box])

  useLayoutEffect(() => {
    function move(now) {
      const position = positionAt(train, track, now)
      marker.current?.setLatLng(position)

      const next = headingAt(track, position, last.current)
      if (next != null) heading.current = next
      last.current = position

      // Rotate the drawing, not the element Leaflet positions
      const drawing = marker.current?.getElement()?.querySelector('svg')
      if (drawing && heading.current != null) {
        drawing.style.transform = `rotate(${heading.current}deg)`
      }
    }
    move(performance.now())
    return onTick(move)
  }, [train, track, selected, icon])

  return (
    <Marker
      // Leaflet only reads Tooltip "permanent" on creation, so remount on select
      key={selected ? 'selected' : 'plain'}
      ref={marker}
      position={start}
      icon={icon}
      zIndexOffset={selected ? 1000 : 0}
      eventHandlers={{ click: () => onSelect(train.uid) }}
    >
      <Tooltip key={box} direction="top" offset={[0, -(box / 2 + 2)]} permanent={selected}>
        {train.headcode || train.uid} · {status.label}
      </Tooltip>
    </Marker>
  )
}
