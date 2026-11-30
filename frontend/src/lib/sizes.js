import { useEffect, useState } from 'react'

// Very large screens: bigger interface, so it can still be read.
// Needs both width and height, so phones and laptops are never affected
const SCREENS = [
  { query: '(min-width: 3400px) and (min-height: 1800px)', scale: 1.75 }, // 4K monitor or TV
  { query: '(min-width: 2400px) and (min-height: 1200px)', scale: 1.25 }, // 1440p and ultrawide
]

function screenScale() {
  return SCREENS.find(screen => window.matchMedia(screen.query).matches)?.scale ?? 1
}

// Updates when the window is resized or dragged to another monitor
export function useUiScale() {
  const [scale, setScale] = useState(screenScale)

  useEffect(() => {
    const update = () => setScale(screenScale())
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  return scale
}

// Sizes in pixels for how far the map is zoomed out
const FAR = { arrow: 12, terminus: 18, stop: 2.5, track: 2.5, saved: 2, network: 1 }
const MID = { arrow: 16, terminus: 20, stop: 3, track: 3, saved: 2.5, network: 1.5 }
const NEAR = { arrow: 22, terminus: 22, stop: 4, track: 4, saved: 3, network: 2 }

export function mapSizes(zoom, scale) {
  const base = zoom <= 7 ? FAR : zoom <= 9 ? MID : NEAR
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, value * scale]))
}
