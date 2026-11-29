import '../css/Legend.css'

export default function Legend({ colours }) {
  const items = [
    ['dot', colours.ontime, 'On time'],
    ['dot', colours.late, 'Late'],
    ['dot', colours.severe, '10+ min'],
    ['hollow', colours.none, 'No report'],
    ['dashed-dot', colours.none, 'Approximate'],
    ['line', colours.accent, 'Travelled'],
    ['dashed-line', colours.ahead, 'Ahead'],
    ['line', colours.saved, 'Saved route'],
  ]

  return (
    <ul className="legend glass" aria-label="Map key">
      {items.map(([shape, colour, label]) => (
        <li key={label}>
          <span className={`key key-${shape}`} style={{ color: colour }} />
          {label}
        </li>
      ))}
    </ul>
  )
}
