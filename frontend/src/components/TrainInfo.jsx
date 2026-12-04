import { useState } from 'react'
import Icon from './Icon'
import { trainLink, copyText } from '../lib/link'
import { latenessInfo, operatorColour, formatTime } from '../lib/status'
import '../css/Traininfo.css'

// How far through the timetabled journey "now" is, 0 to 100
function progressPercent(stops, now) {
  const start = new Date(stops[0].schedDep || stops[0].schedArr).getTime()
  const last = stops[stops.length - 1]
  const end = new Date(last.schedArr || last.schedDep).getTime()
  if (!now || !(end > start)) return null
  return Math.min(100, Math.max(0, ((now.getTime() - start) / (end - start)) * 100))
}

function Timeline({ stops, train }) {
  const nextIndex = stops.findIndex(s => !s.passed && !s.isCancelled)
  const enRoute = nextIndex > 0 && stops.some(s => s.passed)

  return (
    <ol className="timeline">
      {stops.map((stop, i) => {
        let state = 'future'
        if (stop.passed) state = 'passed'
        else if (i === nextIndex) state = 'next'
        if (stop.isCancelled) state = 'cancelled'

        const time = i === 0 ? stop.schedDep || stop.schedArr : stop.schedArr || stop.schedDep

        return [
          enRoute && i === nextIndex && (
            <li className="stop stop-now" key="now">
              <span className="stop-mark" />
              <span className="stop-name">Between {train.legFrom} and {train.legTo}</span>
              <span />
            </li>
          ),
          <li className={`stop stop-${state}`} key={`${stop.crs}-${i}`}>
            <span className="stop-mark" />
            <span className="stop-name">
              {stop.name}
              {stop.isCancelled && <small>Not calling here</small>}
              {!stop.isCancelled && stop.platform && <small>Platform {stop.platform}</small>}
            </span>
            <span className="stop-time">{formatTime(time)}</span>
          </li>,
        ]
      })}
    </ol>
  )
}

export default function TrainInfo({ train, journey, loading, arrival, now, saved, onToggleSave, follow, onToggleFollow, onMinimise, onClose }) {
  const status = latenessInfo(train.latenessMinutes)
  const stops = journey?.stops ?? []
  const nextStop = stops.find(s => !s.passed && !s.isCancelled)
  const first = stops[0]
  const last = stops[stops.length - 1]
  const progress = stops.length > 1 ? progressPercent(stops, now) : null
  const name = train.headcode || train.uid
  const [copied, setCopied] = useState(false)

  async function share() {
    const ok = await copyText(trainLink(train.uid))
    setCopied(ok)
    if (ok) setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section className="train-info glass" aria-label={`Train ${name}`}>
      <div className="info-top">
        <div className="info-head">
          <span className="info-headcode">{name}</span>
          {train.isEstimate && <span className="info-est" title="Position estimated from the timetable">EST</span>}
          <span className="info-spacer" />
          <button className={saved ? 'icon-btn is-saved' : 'icon-btn'} onClick={onToggleSave} aria-pressed={saved} aria-label={saved ? 'Remove from saved' : 'Save train'}>
            <Icon name="star" filled={saved} />
          </button>
          <button className="icon-btn" onClick={share} aria-label="Copy link to this train" title={copied ? 'Link copied' : 'Copy link'}>
            <Icon name={copied ? 'info' : 'link'} />
          </button>
          <button className="icon-btn" onClick={share} aria-label="Copy link to this train" title={copied ? 'Link copied' : 'Copy link'}>
            <Icon name={copied ? 'info' : 'link'} />
          </button>
          <button className="icon-btn" onClick={onMinimise} aria-label="Minimise" title="Minimise">
            <Icon name="minimise" />
          </button>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        <h2 className="info-route">{train.origin} → {train.destination}</h2>

        <div className="info-operator">
          <span className="dot" style={{ background: operatorColour(train.operator) }} />
          {train.operator}
          <span className={`pill pill-${status.key}`}>{status.label}</span>
        </div>

        {progress !== null && (
          <div className="info-progress">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
              <div className="progress-knob" style={{ left: `${progress}%` }} />
            </div>
            <div className="progress-ends">
              <span><b>{formatTime(first.schedDep || first.schedArr)}</b> departs</span>
              <span>arrives <b>{formatTime(last.schedArr || last.schedDep)}</b></span>
            </div>
          </div>
        )}

        {arrival ? (
          <div className={`info-now info-${arrival.key}`}>
            {arrival.key === 'arrived' ? (
              <>
                <span className="info-label">Journey complete</span>
                <strong>Arrived at {train.destination}</strong>
                <span>{last?.actualArr ? 'Reported' : 'Due'} <b>{formatTime(arrival.at)}</b></span>
              </>
            ) : (
              <>
                <span className="info-label">Not in the latest data</span>
                <strong>Last seen between {train.legFrom} and {train.legTo}</strong>
                <span>The train may be stopped at a station, or no longer reported.</span>
              </>
            )}
          </div>
        ) : (
          <div className="info-now">
            <span className="info-label">Estimated position</span>
            <strong>Between {train.legFrom} and {train.legTo}</strong>
            {nextStop && (
              <span>
                Next stop {nextStop.name}
                {(nextStop.schedArr || nextStop.schedDep) && <>, timetabled <b>{formatTime(nextStop.schedArr || nextStop.schedDep)}</b></>}
              </span>
            )}
            {train.isApproximate && <span>Track route unavailable for this section</span>}
          </div>
        )}

        {!arrival && (
          <button className={follow ? 'follow-btn is-active' : 'follow-btn'} onClick={onToggleFollow} aria-pressed={follow}>
            <Icon name="target" size={16} />
            {follow ? 'Following' : 'Follow'}
          </button>
        )}
      </div>

      <div className="info-subhead">
        <span>Calling points</span>
        {stops.length > 0 && <span>{stops.length} stops</span>}
      </div>

      <div className="info-stops">
        {stops.length > 0 && <Timeline stops={stops} train={train} />}
        {stops.length === 0 && <p className="empty">{loading ? 'Loading route…' : 'Route not available'}</p>}
      </div>

      <div className="info-footnote">
        <Icon name="info" size={14} />
        {arrival ? 'Last known position, from the timetable' : 'Position estimated from timetable data'}
      </div>
    </section>
  )
}
