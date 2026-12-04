import Icon from './Icon'
import { latenessInfo } from '../lib/status'
import '../css/Pill.css'

// The selected train, shrunk so the whole map is visible
export default function TrainPill({ train, arrival, onExpand, onClose }) {
  const status = latenessInfo(train.latenessMinutes)
  const name = train.headcode || train.uid

  return (
    <div className="train-pill glass">
      <button className="pill-main" onClick={onExpand} aria-label={`Show details for ${name}`}>
        <span className="headcode">{name}</span>
        <span className="pill-dest">{arrival?.key === 'arrived' ? 'arrived at' : 'to'} {train.destination}</span>
        <span className={`pill pill-${status.key}`}>{status.label}</span>
        <Icon name="expand" size={16} />
      </button>
      <button className="icon-btn" onClick={onClose} aria-label="Deselect train">
        <Icon name="close" size={16} />
      </button>
    </div>
  )
}
