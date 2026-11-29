import { useState, useEffect } from 'react'
import { fetchTrains } from '../api/trains'
export function useTrains(intervalMs = 60000) {
  const [trains, setTrains] = useState([])
  const [coverage, setCoverage] = useState([])
  const [updatedAt, setUpdatedAt] = useState(null)
  const [error, setError] = useState(null)
  const [stale, setStale] = useState(false)

  useEffect(() => {
    
    async function getTrains() {
      try {
        const result = await fetchTrains()
        // receivedAt lets the map animate from this moment. Stale data gets
        // none, so those trains stay still
        const receivedAt = result.stale === true ? null : performance.now()
        setTrains(result.trains.map(train => ({ ...train, receivedAt })))
        setCoverage(result.coverage ?? [])
        setUpdatedAt(new Date())
        setError(null)
        

        if (result.stale    === true) {
          setStale(true)
        } else{
          setStale(false)}
      } catch (err) {
        setError(err.message)
      }}    
    getTrains()
    
    
    const intervalId =setInterval(
      getTrains, intervalMs)
    
    
    return function cleanup() {
      clearInterval(intervalId)
    }}, [intervalMs])

  return {
    trains, coverage, updatedAt, 
    error, stale}}