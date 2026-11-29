import { useState, useEffect, useRef } from 'react'
import { API_BASE } from '../api/base'

// Each saved train costs one journey request per refresh, so keep this small
const MAX_PINNED = 5
const STORAGE_KEY = 'trainradar.saved'

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return Array.isArray(saved) ? saved.slice(-MAX_PINNED) : []
  } catch {
    return []
  }
}

export function usePin(trains, intervalMs = 60000) {
  const [pinnedUids, setPinnedUids] = useState(readSaved)
  const [journeys, setJourneys] = useState({})
  const [notifications, setNotifications] = useState([])
  const previousJourneys = useRef({})

  function togglePin(uid) {
    setPinnedUids(function (currentPins) {
      if (currentPins.includes(uid)) {
        return currentPins.filter(function (pinnedUid) {
          return pinnedUid !== uid
        })
      }
      if (currentPins.length >= MAX_PINNED) {
        return [...currentPins.slice(1), uid]
      }
      return [...currentPins, uid]
    })
  }

  function dismiss(notificationId) {
    setNotifications(function (currentNotifications) {
      return currentNotifications.filter(function (notification) {
        return notification.id !== notificationId
      })
    })
  }

  useEffect(function () {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pinnedUids))
    } catch {
      // Storage can be blocked; saving then lasts for this visit only
    }
  }, [pinnedUids])

  // Which saved trains are currently running. Saved trains load from storage
  // before the first /api/trains reply, so the effect must rerun when it lands.
  const runningKey = pinnedUids
    .map(uid => uid + ':' + (trains.find(t => t.uid === uid)?.runDate ?? ''))
    .join(',')

  useEffect(function () {
    if (pinnedUids.length === 0) {
      setJourneys({})
      previousJourneys.current = {}
      return
    }

    let isCancelled = false

    async function loadJourneys() {
      const newJourneys = {}
      const newNotifications = []

      for (let i = 0; i < pinnedUids.length; i++) {
        const uid = pinnedUids[i]

        const train = trains.find(function (t) {
          return t.uid === uid
        })

        if (!train || !train.runDate) {
          continue
        }

        try {
          const response = await fetch(
                        API_BASE + '/api/journey/' + uid + '/' + train.runDate
          )

          if (!response.ok) {
            continue
          }

          const journeyData = await response.json()
          newJourneys[uid] = journeyData

          const oldJourney = previousJourneys.current[uid]
          if (oldJourney) {
            for (let j = 0; j < journeyData.stops.length; j++) {
              const stop = journeyData.stops[j]

              const oldStop = oldJourney.stops.find(function (s) {
                return s.crs === stop.crs
              })

              if (oldStop && !oldStop.passed && stop.passed) {
                newNotifications.push({
                  id: uid + '-' + stop.crs + '-' + Date.now(),
                  headcode: train.headcode || uid,
                  text: 'Reported at ' + stop.name,
                })
              }
            }
          }
        } catch {
        }
      }

      if (isCancelled) {
        return
      }

      previousJourneys.current = newJourneys
      setJourneys(newJourneys)

      if (newNotifications.length > 0) {
        setNotifications(function (currentNotifications) {
          return currentNotifications.concat(newNotifications)
        })
      }
    }

    loadJourneys()
    const intervalId = setInterval(loadJourneys, intervalMs)

    return function cleanup() {
      isCancelled = true
      clearInterval(intervalId)
    }
  }, [runningKey, intervalMs])

  return {
    pinnedUids,
    togglePin,
    journeys,
    notifications,
    dismiss,
  }
}