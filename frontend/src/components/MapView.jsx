import { useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Marker, Popup, Polyline, ZoomControl } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import '../css/Terminus.css'

import ZoomToTrain from './ZoomToTrain'
import InView from './InView'
import ZoomLevel from './ZoomLevel'
import TrainMarker from './TrainMarker'
import { useLegTracks, legKey } from '../hooks/useLegTracks'
import { useAllLegs } from '../hooks/allLegs'
import Legend from "./Legend";
import { LAYERS } from '../basemaps'
import { MAP_COLOURS, travelledColours } from '../lib/status'
import { mapSizes } from '../lib/sizes'

function fmt(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// Origin and destination need a letter inside the marker, which a
// CircleMarker cannot do, so these two are divIcons instead.
function terminusIcon(letter, kind, size) {
  return L.divIcon({
    className: 'terminus-marker',
    html: `<span class="terminus-${kind}" style="width:${size}px;height:${size}px;font-size:${size * 0.55}px">${letter}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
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
  trains, theme, scale, selectedTrain, journey, journeyLoading, onSelect, savedJourneys,
  follow, onStopFollow, onInViewChange,
}) {
  const [zoom, setZoom] = useState(10)
  const sizes = mapSizes(zoom, scale)
  const tiles = LAYERS[theme]
  const colours = MAP_COLOURS[theme]
  const all = useAllLegs()
  const tracks = useLegTracks(trains)
  // Travelled track changes colour where the train started running late
  const travelled = journey ? travelledColours(journey.stops, colours) : new Map()

  return (
    <div className="map-wrap">
      <MapContainer center={[53.4808, -2.2426]} zoom={10} className="map" zoomControl={false}>
        <ZoomControl position="bottomright" />
        <ZoomLevel onChange={setZoom} />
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
            pathOptions={{ color: colours.network, weight: sizes.network, opacity: 0.6 }}
          />
        ))}

        <ZoomToTrain
          train={selectedTrain}
          track={selectedTrain && tracks.get(legKey(selectedTrain))}
          journey={journey}
          loading={journeyLoading}
          follow={follow}
          onStopFollow={onStopFollow}
          scale={scale}
        />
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
            lineColor = travelled.get(leg.to) ?? colours.accent
            lineDash = null
            lineOpacity = 0.85
          }

          return (
            <Polyline
              key={leg.from + '-' + leg.to + '-' + i}
              positions={leg.coordinates}
              pathOptions={{
                color: lineColor,
                weight: sizes.track,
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
              pathOptions={{ color: colours.saved, weight: sizes.saved, opacity: 0.55 }}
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
                icon={terminusIcon(isOrigin ? 'S' : 'D', isOrigin ? 'start' : 'end', sizes.terminus)}
              >
                {popup}
              </Marker>
            )
          }

          return (
            <CircleMarker
              key={stop.crs + '-' + i}
              center={latlon}
              radius={sizes.stop}
              pathOptions={{
                color: stop.isCancelled ? colours.cancelled : stop.passed ? travelled.get(stop.crs) ?? colours.accent : colours.ahead,
                fillColor: stop.isCancelled ? colours.cancelled : stop.passed ? travelled.get(stop.crs) ?? colours.accent : colours.ring,
                fillOpacity: 1,
                weight: sizes.stop / 2,
              }}
            >
              {popup}
            </CircleMarker>
          )
        })}

        {trains.map(train => (
          <TrainMarker
            key={train.uid}
            train={train}
            track={tracks.get(legKey(train))}
            selected={train.uid === selectedTrain?.uid}
            colours={colours}
            size={sizes.arrow}
            scale={scale}
            onSelect={onSelect}
          />
        ))}
      </MapContainer>
      <Legend colours={colours} />
    </div>
  )
}