import ServiceRow from './ServiceRow'
import SearchBox from './SearchBox'
import Icon from './Icon'
import '../css/Sidebar.css'

export default function Sidebar({
  trains, allTrains, loading, inView, tab, onTabChange, savedCount, savedNotRunning,
  filters, onFiltersChange, selectedUid, onSelect, pinnedUids, onTogglePin,
  sheetOpen, onToggleSheet, onExpand, onCollapse,
}) {
  const operators = [...new Set(allTrains.map(t => t.operator).filter(Boolean))].sort()
  const delayed = trains.filter(t => t.latenessMinutes > 0).length
  const visible = inView ? trains.filter(t => inView.includes(t.uid)).length : null
  const hasFilters = filters.query || filters.delayedOnly || filters.operator

  function update(change) {
    onFiltersChange({ ...filters, ...change })
  }

  let emptyText = null
  if (loading) emptyText = 'Loading live trains. The server can take a minute to wake up.'
  else if (trains.length === 0 && hasFilters) emptyText = 'No matching services'
  else if (trains.length === 0 && tab === 'saved') emptyText = 'Tap the star on a train to save it'
  else if (trains.length === 0) emptyText = 'No live services'

  return (
    <aside className={sheetOpen ? 'sidebar glass is-open' : 'sidebar glass'}>
      <button
        className="sheet-handle"
        onClick={onToggleSheet}
        aria-expanded={!!sheetOpen}
        aria-label={sheetOpen ? 'Hide services list' : 'Show services list'}>
        <span className="sheet-grip" />
        <span className="sheet-title">Active services <span>{allTrains.length}</span></span>
      </button>

      <div className="sidebar-controls">
        <div className="search-row">
          <SearchBox value={filters.query} onChange={query => update({ query })} onShortcut={onExpand} />
          <button type="button" className="icon-btn collapse-btn" onClick={onCollapse} aria-label="Collapse list" title="Collapse list">
            <Icon name="collapse" />
          </button>
        </div>

        <div className="segmented">
          <button className={tab === 'trains' ? 'is-active' : ''} aria-pressed={tab === 'trains'} onClick={() => onTabChange('trains')}>
            Trains
          </button>
          <button className={tab === 'saved' ? 'is-active' : ''} aria-pressed={tab === 'saved'} onClick={() => onTabChange('saved')}>
            Saved{savedCount > 0 && ` (${savedCount})`}
          </button>
        </div>

        <div className="chips">
          <button
            className={filters.delayedOnly ? 'chip is-active' : 'chip'}
            aria-pressed={filters.delayedOnly}
            onClick={() => update({ delayedOnly: !filters.delayedOnly })}>
            <span className="dot chip-dot-late" />Delayed
          </button>
          <select
            className={filters.operator ? 'chip is-active' : 'chip'}
            aria-label="Operator"
            value={filters.operator}
            onChange={e => update({ operator: e.target.value })}>
            <option value="">All operators</option>
            {operators.map(op => <option key={op} value={op}>{op}</option>)}
          </select>
        </div>
      </div>

      <div className="sidebar-summary">
        <strong>{trains.length} {trains.length === 1 ? 'train' : 'trains'}</strong>
        {visible !== null && ` · ${visible} in view`}
        {delayed > 0 && ` · ${delayed} delayed`}
      </div>

      <div className="sidebar-list">
        {emptyText && <p className="empty">{emptyText}</p>}
        {trains.map(t => (
          <ServiceRow
            key={t.uid}
            train={t}
            selected={t.uid === selectedUid}
            onSelect={onSelect}
            pinned={pinnedUids.includes(t.uid)}
            onTogglePin={onTogglePin} />
        ))}
        {tab === 'saved' && savedNotRunning > 0 && (
          <p className="empty">{savedNotRunning} saved {savedNotRunning === 1 ? 'train is' : 'trains are'} not running right now</p>
        )}
      </div>
    </aside>
  )
}
