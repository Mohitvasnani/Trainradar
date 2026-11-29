import { useState, useEffect } from 'react'
import { API_BASE } from '../api/base'

export function useJourney(train) {
  // What came back for the last request, tagged with the train it was for
  const [result, setResult] = useState({ key: null, journey: null })

  const uid = train?.uid
  const runDate = train?.runDate
  // Changes on every poll, so passed stops keep up with the train
  const estimatedAt = train?.estimatedAt
  const key = uid && runDate ? `${uid}/${runDate}` : null

  useEffect(function () {
    if (!key) return

    let isCancelled = false

    fetch(`${API_BASE}/api/journey/${key}`)
      .then(function (response) {
        if (!response.ok) throw new Error('Failed to fetch journey')
        return response.json()
      })
      .then(function (data) {
        if (!isCancelled) setResult({ key, journey: data })
      })
      .catch(function () {
        // Keep the last good copy of this train if a refresh fails
        if (!isCancelled) {
          setResult(prev => (prev.key === key ? prev : { key, journey: null }))
        }
      })

    return function cleanup() {
      isCancelled = true
    }
  }, [key, estimatedAt])

  const isCurrent = key !== null && result.key === key
  return {
    journey: isCurrent ? result.journey : null,
    loading: key !== null && !isCurrent,
  }
}
