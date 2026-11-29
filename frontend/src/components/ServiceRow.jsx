import Icon from './Icon'
import { latenessInfo, operatorColour } from '../lib/status'
import '../css/Servicerow.css'

export default function ServiceRow({ train, selected, onSelect, pinned, onTogglePin }) {
  const isLive = train.lat != null
  const status = isLive ? latenessInfo(train.latenessMinutes) : { key: 'none', label: 'No live data' }
  const name = train.headcode || train.uid
  const hasNext = train.legTo && train.legTo !== train.destination

  let rowClass = 'service-row'
  if (selected) rowClass += ' is-selected'
  if (!isLive) rowClass += ' is-stale'

  return (
    <div className={rowClass}>
      <button type="button" className="row-main" onClick={() => onSelect(train.uid)} aria-current={selected || undefined}>
        <span className="row-top">
          <span className="headcode">{name}</span>
          <span className={`pill pill-${status.key}`}>{status.label}</span>
        </span>
        <span className="row-route">{train.origin} → {train.destination}</span>
        <span className="row-sub">
          <span className="dot" style={{ background: operatorColour(train.operator) }} />
          <span>{train.operator}{hasNext && ` · next ${train.legTo}`}</span>
        </span>
      </button>
      <button
        type="button"
        className={pinned ? 'icon-btn row-save is-saved' : 'icon-btn row-save'}
        onClick={() => onTogglePin(train.uid)}
        aria-pressed={pinned}
        aria-label={pinned ? `Remove ${name} from saved` : `Save ${name}`}
      >
        <Icon name="star" size={16} filled={pinned} />
      </button>
    </div>
  )
}
