import { useState } from 'react'
import { useTrains } from './hooks/useTrains'
import { useJourney } from './hooks/useJourney'
import { usePin } from './hooks/usePin'

import Header from './components/Header'
import Sidebar from './components/Sidebar'
import MapView from './components/MapView'
import TrainInfo from './components/TrainInfo'
import Notify from './components/Notify'
import TrainPill from './components/TrainPill'
import Icon from './components/Icon'
import { filterTrains } from './lib/filterTrains'
import { arrivalState } from './lib/arrival'
import { trainFromUrl, writeTrainToUrl } from './lib/link'
import { useUiScale } from './lib/sizes'
import './theme.css'
import './App.css'
import './css/Screen.css'

const THEME_KEY = 'trainradar.theme'
const LIST_KEY = 'trainradar.list'

// Storage can be blocked; the setting then lasts for this visit only
function remember(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    return
  }
}

function readListOpen() {
  try {
    return localStorage.getItem(LIST_KEY) !== 'closed'
  } catch {
    return true
  }
}

function readTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

export default function App() {
  const scale = useUiScale()
  const [theme, setTheme] = useState(readTheme)
  const [selectedUid, setSelectedUid] = useState(trainFromUrl)
  const [follow, setFollow] = useState(false)
  const [filters, setFilters] = useState({ query: '', delayedOnly: false, operator: '' })
  const [tab, setTab] = useState('trains')
  const [inView, setInView] = useState(null)
  // Mobile only: whether the bottom sheet (service list) is expanded
  const [sheetOpen, setSheetOpen] = useState(false)
  // Desktop: the list panel can be collapsed to a button
  const [listOpen, setListOpen] = useState(readListOpen)
  // The selected train can shrink to a pill so the map is clear
  const [infoMinimised, setInfoMinimised] = useState(false)

  const { trains, coverage, updatedAt, error, stale } = useTrains()
  const { pinnedUids, journeys, notifications, togglePin, dismiss } = usePin(trains)

  // R17: keep the last copy of the selected train, so it does not vanish from
  // the panel the moment it drops out of the feed
  const [lastSeen, setLastSeen] = useState(null)
  const [dismissedNotes, setDismissedNotes] = useState([])
  const live = trains.find(t => t.uid === selectedUid)
  if (live && live !== lastSeen) setLastSeen(live)
  const selectedTrain = live ?? (lastSeen && lastSeen.uid === selectedUid ? lastSeen : undefined)
  const gone = Boolean(selectedTrain) && !live
  const { journey, loading } = useJourney(selectedTrain)
  const arrival = arrivalState({ gone, train: selectedTrain, stops: journey?.stops ?? [], now: updatedAt })

  // Notes about the selected train. Derived each render, so no effect needed
  const notes = []
  if (selectedTrain && arrival?.key === 'arrived') {
    notes.push({
      id: `arrived-${selectedTrain.uid}`,
      headcode: selectedTrain.headcode || selectedTrain.uid,
      text: `Arrived at ${selectedTrain.destination}`,
    })
  }
  if (selectedUid && !selectedTrain && updatedAt) {
    notes.push({
      id: `missing-${selectedUid}`,
      headcode: 'Train not found',
      text: 'It is not in the latest data. It may not be running, or may be off the Manchester board.',
    })
  }
  const visibleNotes = notes.filter(n => !dismissedNotes.includes(n.id))

  function dismissNote(id) {
    if (notes.some(n => n.id === id)) setDismissedNotes(prev => prev.concat(id))
    else dismiss(id)
  }

  const filtered = filterTrains(trains, filters)
  const listed = tab === 'saved' ? filtered.filter(t => pinnedUids.includes(t.uid)) : filtered

  // The selected train stays on the map even if a filter hides it from the list
  const onMap = selectedTrain && !filtered.includes(selectedTrain)
    ? filtered.concat(selectedTrain)
    : filtered

  const savedNotRunning = pinnedUids.filter(uid => !trains.some(t => t.uid === uid)).length

  function select(uid) {
    setSelectedUid(uid)
    writeTrainToUrl(uid)
    setFollow(false)
    setSheetOpen(false)
    setInfoMinimised(false)
  }

  function showList(open) {
    setListOpen(open)
    remember(LIST_KEY, open ? 'open' : 'closed')
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    remember(THEME_KEY, next)
  }

  const classes = ['app']
  if (!listOpen) classes.push('list-collapsed')
  // has-selection means the full train panel is on screen
  if (selectedTrain && !infoMinimised) classes.push('has-selection')
  if (selectedTrain && infoMinimised) classes.push('has-pill')

  return (
    <div className={classes.join(' ')} data-theme={theme} style={{ '--ui-scale': scale }}>
      <MapView
        trains={onMap}
        theme={theme}
        scale={scale}
        selectedTrain={selectedTrain}
        journey={journey}
        journeyLoading={loading}
        onSelect={select}
        savedJourneys={journeys}
        follow={follow}
        onStopFollow={() => setFollow(false)}
        onInViewChange={setInView}
      />

      <Header
        theme={theme}
        onToggleTheme={toggleTheme}
        coverage={coverage}
        updatedAt={updatedAt}
        stale={stale}
        error={error}
      />

      {!listOpen && (
        <button className="list-pill glass" onClick={() => showList(true)}>
          <Icon name="list" />
          Trains <span>{trains.length}</span>
        </button>
      )}

      <Sidebar
        onExpand={() => showList(true)}
        onCollapse={() => showList(false)}
        trains={listed}
        allTrains={trains}
        loading={!updatedAt && !error}
        inView={inView}
        tab={tab}
        onTabChange={setTab}
        savedCount={pinnedUids.length}
        savedNotRunning={savedNotRunning}
        filters={filters}
        onFiltersChange={setFilters}
        selectedUid={selectedUid}
        onSelect={select}
        sheetOpen={sheetOpen}
        onToggleSheet={() => setSheetOpen(!sheetOpen)}
        pinnedUids={pinnedUids}
        onTogglePin={togglePin}
      />

      {selectedTrain && infoMinimised && (
        <TrainPill
          train={selectedTrain}
          arrival={arrival}
          onExpand={() => setInfoMinimised(false)}
          onClose={() => select(null)}
        />
      )}

      {selectedTrain && !infoMinimised && (
        <TrainInfo
          onMinimise={() => setInfoMinimised(true)}
          train={selectedTrain}
          journey={journey}
          loading={loading}
          arrival={arrival}
          now={updatedAt}
          saved={pinnedUids.includes(selectedTrain.uid)}
          onToggleSave={() => togglePin(selectedTrain.uid)}
          follow={follow}
          onToggleFollow={() => setFollow(!follow)}
          onClose={() => select(null)}
        />
      )}

      <Notify items={notifications.concat(visibleNotes)} onDismiss={dismissNote} />
    </div>
  )
}
