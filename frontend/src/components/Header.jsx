import Icon from './Icon'
import '../css/Header.css'

const BOARD_NAMES = { MAN: 'Manchester' }

export default function Header({ theme, onToggleTheme, coverage, updatedAt, error, stale }) {
  let label = 'Loading'
  let level = 'loading'

  if (error) {
    label = 'Connection problem'
    level = 'error'
  } else if (stale) {
    label = 'Last known positions'
    level = 'stale'
  } else if (updatedAt) {
    label = 'Live'
    level = 'live'
  }

  const boards = coverage.map(crs => BOARD_NAMES[crs] || crs).join(', ')

  return (
    <header className="header">
      <div className="brand glass">
        <img src="/lockup.svg" alt="TrainRadar" className="brand-logo" />
        {boards && <span className="brand-coverage">{boards} board</span>}
      </div>

      <div className="header-right">
        <div className={`status glass status-${level}`} role="status" title={error || 'Positions are estimated'}>
          <span className="status-dot" />
          <span className="status-label">{label}</span>
          {updatedAt && <span className="status-time">{updatedAt.toLocaleTimeString()}</span>}
        </div>
        <button
          className="theme-btn glass"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
        </button>
      </div>
    </header>
  )
}
