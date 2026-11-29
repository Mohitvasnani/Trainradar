import { MapContainer, TileLayer, CircleMarker, Marker, Popup, Polyline, Tooltip, ZoomControl } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import '../css/Terminus.css'

import ZoomToTrain from './ZoomToTrain'
import InView from './InView'
import { useAllLegs } from '../hooks/allLegs'
import Legend from "./Legend";
import { LAYERS } from '../basemaps'
import { MAP_COLOURS, latenessInfo } from '../lib/status'

function fmt(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// Origin and destination need a letter inside the marker, which a
// CircleMarker cannot do, so these two are divIcons instead.
function terminusIcon(letter, kind) {
  return L.divIcon({
    className: 'terminus-marker',
    html: `<span class="terminus-${kind}">${letter}</span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -11],
  })
}

function getStopPosition(journey, crs) {
  for (let i = 0; i < journey.legs.length; i++) {
    const leg = journey.legs[i]
    if (leg.from === crs) {
      return leg.coordinates[0]
    }
    if (leg.to === crs) {
      return leg.coordinates[leg.coordinates.length - 1]
    }
  }
  return null
}

export default function MapView({
  trains, theme, selectedTrain, journey, onSelect, savedJourneys,
  follow, onStopFollow, onInViewChange,
}) {
  const tiles = LAYERS[theme]
  const colours = MAP_COLOURS[theme]
  const all = useAllLegs()

  return (
    <div className="map-wrap">
      <MapContainer center={[53.4808, -2.2426]} zoom={10} className="map" zoomControl={false}>
        <ZoomControl position="bottomright" />
        <TileLayer
          key={theme}
          url={tiles.url}
          attribution={tiles.attribution}
          maxZoom={tiles.maxZoom || 19}
          maxNativeZoom={tiles.maxNativeZoom}
          detectRetina={true}
        />

        {all.map((leg, i) => (
          <Polyline
            key={`bg-${leg.from}-${leg.to}-${i}`}
            positions={leg.coordinates}
            pathOptions={{ color: colours.network, weight: 2, opacity: 0.6 }}
          />
        ))}

        <ZoomToTrain train={selectedTrain} follow={follow} onStopFollow={onStopFollow} />
        <InView trains={trains} onChange={onInViewChange} />

        {journey && journey.legs.map((leg, i) => {
          // No geometry means no line. An approximate leg is a straight
          // segment between two stations, which would cut through buildings
          // and claim track that isn't there. The train marker still shows,
          // hollow, so the service stays visible without the map lying.
          if (leg.approximate) return null

          let lineColor = colours.ahead
          let lineDash = '6 8'
          let lineOpacity = 0.5

          if (leg.passed) {
            lineColor = colours.accent
            lineDash = null
            lineOpacity = 0.85
          }

          return (
            <Polyline
              key={leg.from + '-' + leg.to + '-' + i}
              positions={leg.coordinates}
              pathOptions={{
                color: lineColor,
                weight: 4,
                opacity: lineOpacity,
                dashArray: lineDash,
              }}
            />
          )
        })}

        {savedJourneys && Object.keys(savedJourneys).map(uid => {
          const saved = savedJourneys[uid]
          return saved.legs.filter(leg => !leg.approximate).map((leg, i) => (
            <Polyline
              key={'pin-' + uid + '-' + i}
              positions={leg.coordinates}
              pathOptions={{ color: colours.saved, weight: 3, opacity: 0.55 }}
            />
          ))
        })}

        {journey && journey.stops.map((stop, i) => {
          const latlon = getStopPosition(journey, stop.crs)
          if (!latlon) return null

          const isOrigin = i === 0
          const isDestination = i === journey.stops.length - 1
          const isTerminus = isOrigin || isDestination

          const popup = (
            <Popup>
              <strong>{stop.name}</strong>
              {isOrigin && ' · origin'}
              {isDestination && ' · destination'}
              <br />
              {stop.isCancelled && 'Not calling here'}
              {!stop.isCancelled && stop.passed && `Departed ${fmt(stop.actualDep || stop.actualArr)}`}
              {!stop.isCancelled && !stop.passed && `Due ${fmt(stop.schedArr || stop.schedDep)}`}
            </Popup>
          )

          if (isTerminus) {
            return (
              <Marker
                key={stop.crs + '-' + i}
                position={latlon}
                icon={terminusIcon(isOrigin ? 'S' : 'D', isOrigin ? 'start' : 'end')}
              >
                {popup}
              </Marker>
            )
          }

          return (
            <CircleMarker
              key={stop.crs + '-' + i}
              center={latlon}
              radius={4}
              pathOptions={{
                color: stop.isCancelled ? colours.cancelled : stop.passed ? colours.accent : colours.ahead,
                fillColor: stop.isCancelled ? colours.cancelled : stop.passed ? colours.accent : colours.ring,
                fillOpacity: 1,
                weight: 2,
              }}
            >
              {popup}
            </CircleMarker>
          )
        })}

        {trains.map(train => {
          const isSelected = train.uid === selectedTrain?.uid
          const status = latenessInfo(train.latenessMinutes)
          const colour = colours[status.key]

          // Hollow means no report, dashed means the track position is approximate
          let fillOpacity = status.key === 'none' ? 0.15 : 0.95
          if (train.isApproximate) fillOpacity = 0

          return [
            isSelected && (
              <CircleMarker
                key={train.uid + '-halo'}
                center={[train.lat, train.lon]}
                radius={16}
                interactive={false}
                pathOptions={{ stroke: false, fillColor: colours.accent, fillOpacity: 0.22 }}
              />
            ),
            <CircleMarker
              // Leaflet only reads Tooltip "permanent" on creation, so remount on select
              key={train.uid + (isSelected ? '-selected' : '')}
              center={[train.lat, train.lon]}
              radius={isSelected ? 9 : 6}
              eventHandlers={{ click: () => onSelect(train.uid) }}
              pathOptions={{
                color: isSelected
                  ? colours.accent
                  : (status.key === 'none' || train.isApproximate ? colour : colours.ring),
                fillColor: colour,
                fillOpacity,
                dashArray: train.isApproximate ? '3 3' : null,
                weight: isSelected ? 3 : 1.5,
              }}
            >
              <Tooltip direction="top" offset={[0, -10]} permanent={isSelected}>
                {train.headcode || train.uid} · {status.label}
              </Tooltip>
            </CircleMarker>,
          ]
        })}
      </MapContainer>
      <Legend colours={colours} />
    </div>
  )
}