import { useEffect, useRef } from 'react'
import Icon from './Icon'
import '../css/Searchbox.css'

export default function SearchBox({ value, onChange, onShortcut }) {
  const inputRef = useRef(null)

  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onShortcut()
        // The panel may have been collapsed, so focus after it is shown
        requestAnimationFrame(() => inputRef.current?.focus())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onShortcut])

  return (
    <label className="search">
      <Icon name="search" />
      <input
        ref={inputRef}
        className="search-input"
        aria-label="Search by station, headcode or operator"
        placeholder="Station, headcode, or “A to B”"
        value={value}
        onChange={e => onChange(e.target.value)}
      />
      {value ? (
        <button type="button" className="icon-btn search-clear" onClick={() => onChange('')} aria-label="Clear search">
          <Icon name="close" size={15} />
        </button>
      ) : (
        <kbd className="search-kbd">Ctrl K</kbd>
      )}
    </label>
  )
}
