import { useEffect } from 'react'
import { useMap, useMapEvents } from 'react-leaflet'

// Reports which trains are inside the current map bounds
export default function InView({ trains, onChange }) {
  const map = useMap()
  const key = trains.map(t => `${t.uid}:${t.lat}:${t.lon}`).join('|')

  function report() {
    const bounds = map.getBounds()
    onChange(trains.filter(t => t.lat != null && bounds.contains([t.lat, t.lon])).map(t => t.uid))
  }

  useMapEvents({ moveend: report })

  useEffect(report, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}
