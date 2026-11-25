import ServiceRow from './ServiceRow'
import SearchBox from './SearchBox'
import '../css/Sidebar.css'

export default function Sidebar({ trains, selectedUid, onSelect, search, onSearchChange, onTogglePin, pinnedUids, sheetOpen, onToggleSheet }) {
  const hasSearch = search.from || search.to || search.text

  return (
    <aside className={sheetOpen ? 'sidebar is-open' : 'sidebar'}>
      <button
        className="sheet-handle"
        onClick={onToggleSheet}
        aria-expanded={!!sheetOpen}
        aria-label={sheetOpen ? 'Hide services list' : 'Show services list'}>
        <span className="sheet-grip" />
      </button>
      <h2 className="sidebar-title">
        Active services <span className="sidebar-count">{trains.length}</span>
      </h2>
      <SearchBox
        from={search.from}
        to={search.to}
        text={search.text}
        onChange={onSearchChange}/>
      <div className="sidebar-list">
        {trains.length === 0 && (
          <p className="empty">{hasSearch ? 'No matching services' : 'No live services'}</p>)}
        {trains.map(t => (
          <ServiceRow
            key={t.uid}
            train={t}
            selected={t.uid === selectedUid}
            onSelect={onSelect}
            pinned={pinnedUids.includes(t.uid)}
            onTogglePin={onTogglePin}/>
        ))}
      </div>
    </aside>)
}