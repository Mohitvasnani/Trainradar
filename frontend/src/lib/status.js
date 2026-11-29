// One place for how lateness, operators and times are shown.
// Hex values (not CSS variables) because Leaflet SVG paths cannot resolve var().

export const SEVERE_MINUTES = 10

export const MAP_COLOURS = {
  dark: {
    ontime: '#a3aec0', late: '#f5a524', severe: '#ff6b6b', none: '#a3aec0',
    accent: '#3ddc84', ahead: '#c3cad6', saved: '#9b7cff', network: '#4a5263',
    cancelled: '#ff6b6b', ring: '#0d1118',
  },
  light: {
    ontime: '#64748b', late: '#d97706', severe: '#dc2626', none: '#64748b',
    accent: '#0b7f55', ahead: '#475569', saved: '#6a45d9', network: '#9aa5b5',
    cancelled: '#dc2626', ring: '#ffffff',
  },
}

export function latenessInfo(minutes) {
  if (minutes == null) return { key: 'none', label: 'No report' }
  if (minutes >= SEVERE_MINUTES) return { key: 'severe', label: `+${minutes} min` }
  if (minutes > 0) return { key: 'late', label: `+${minutes} min` }
  if (minutes < 0) return { key: 'ontime', label: `${Math.abs(minutes)} min early` }
  return { key: 'ontime', label: 'On time' }
}

const OPERATOR_COLOURS = [
  ['northern', '#4f7cff'],
  ['transpennine', '#22b5c9'],
  ['wales', '#d6455d'],
  ['crosscountry', '#a855f7'],
  ['avanti', '#2bb3a0'],
  ['west midlands', '#f08a24'],
  ['east midlands', '#8e6bd8'],
]

export function operatorColour(name) {
  const lower = (name || '').toLowerCase()
  const match = OPERATOR_COLOURS.find(([part]) => lower.includes(part))
  return match ? match[1] : '#8d97a8'
}

export function formatTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
