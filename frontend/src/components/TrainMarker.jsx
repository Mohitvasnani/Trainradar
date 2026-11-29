import { useLayoutEffect, useRef, useState } from 'react'
import { CircleMarker, Tooltip } from 'react-leaflet'
import { onTick, positionAt } from '../lib/motion'
import { latenessInfo } from '../lib/status'

export default function TrainMarker({ train, track, selected, colours, onSelect }) {
  const marker = useRef(null)
  const halo = useRef(null)
  // Never changes, so React does not snap the marker back on re-render.
  // All movement goes through setLatLng below.
  const [start] = useState(() => [train.lat, train.lon])

  useLayoutEffect(() => {
    function move(now) {
      const position = positionAt(train, track, now)
      marker.current?.setLatLng(position)
      halo.current?.setLatLng(position)
    }
    move(performance.now())
    return onTick(move)
  }, [train, track, selected])

  const status = latenessInfo(train.latenessMinutes)
  const colour = colours[status.key]

  // Hollow means no report, dashed means the track position is approximate
  let fillOpacity = status.key === 'none' ? 0.15 : 0.95
  if (train.isApproximate) fillOpacity = 0

  return (
    <>
      {selected && (
        <CircleMarker
          ref={halo}
          center={start}
          radius={16}
          interactive={false}
          pathOptions={{ stroke: false, fillColor: colours.accent, fillOpacity: 0.22 }}
        />
      )}
      <CircleMarker
        // Leaflet only reads Tooltip "permanent" on creation, so remount on select
        key={selected ? 'selected' : 'plain'}
        ref={marker}
        center={start}
        radius={selected ? 9 : 6}
        eventHandlers={{ click: () => onSelect(train.uid) }}
        pathOptions={{
          color: selected
            ? colours.accent
            : (status.key === 'none' || train.isApproximate ? colour : colours.ring),
          fillColor: colour,
          fillOpacity,
          dashArray: train.isApproximate ? '3 3' : null,
          weight: selected ? 3 : 1.5,
        }}
      >
        <Tooltip direction="top" offset={[0, -10]} permanent={selected}>
          {train.headcode || train.uid} · {status.label}
        </Tooltip>
      </CircleMarker>
    </>
  )
}
