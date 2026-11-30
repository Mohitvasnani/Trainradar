import '../css/Legend.css'

export default function Legend({ colours }) {
  const items = [
    ['arrow', colours.ontime, 'On time'],
    ['arrow', colours.late, 'Late'],
    ['arrow', colours.severe, '10+ min'],
    ['arrow', colours.none, 'No report'],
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
