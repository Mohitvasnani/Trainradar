// R17: what to say about a selected train that has dropped out of /api/trains.
// A train missing from the list does not prove it arrived (it also happens
// while stopped at a station), so check the last stop's time first.

// Returns null while the train is still in the feed.
//   { key: 'arrived', at }  the last stop's arrival time has passed
//   { key: 'missing' }      not in the latest data, arrival not yet due
export function arrivalState({ gone, train, stops, now }) {
  if (!gone) return null
  const last = stops[stops.length - 1]
  if (!last || !now) return { key: 'missing' }

  // Prefer the real arrival; otherwise the timetable plus the last known lateness
  let at = last.actualArr || null
  if (!at) {
    const sched = last.schedArr || last.schedDep
    if (!sched) return { key: 'missing' }
    const late = train.latenessMinutes ?? 0
    at = new Date(new Date(sched).getTime() + late * 60000).toISOString()
  }

  if (last.actualArr || now.getTime() >= new Date(at).getTime()) {
    return { key: 'arrived', at }
  }
  return { key: 'missing' }
}
