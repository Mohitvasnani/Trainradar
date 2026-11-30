import { useMapEvents } from 'react-leaflet'

// Reports the map's zoom level, so things can be drawn smaller when zoomed out
export default function ZoomLevel({ onChange }) {
  const map = useMapEvents({ zoomend: () => onChange(map.getZoom()) })
  return null
}
