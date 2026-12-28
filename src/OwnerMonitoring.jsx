import React, { useEffect, useState } from 'react'
import { api } from './backendClient.js'
import { Icon, StatusBadge } from './ui.jsx'

const statuses = ['Reported', 'In Progress', 'Resolved']
const titles = { received: 'Complaint received', assigned: 'Assignment updated', progress: 'Progress published' }
const icons = { received: 'clipboard', assigned: 'pin', progress: 'check' }
const pakistanTime = new Intl.DateTimeFormat('en-PK', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi',
})

export function useOwnerMonitoring(token, section) {
  const [page, setPage] = useState({ unreadOnly: false, cursors: [] })
  const [state, setState] = useState({ key: '', data: null, error: '' })
  const [revision, setRevision] = useState(0)
  const [saving, setSaving] = useState(false)
  const [readError, setReadError] = useState('')
  const viewingInbox = section === 'Notifications'
  const before = viewingInbox ? page.cursors.at(-1) : undefined
  const query = new URLSearchParams()
  if (before) query.set('before', before)
  if (viewingInbox && page.unreadOnly) query.set('unread', 'true')
  const key = query.toString()

  function refresh() {
    setRevision(value => value + 1)
  }

  useEffect(() => {
    const controller = new AbortController()
    let loading = false
    async function load() {
      if (loading) return
      loading = true
      try {
        const data = await api('/owner/monitor' + (key ? '?' + key : ''), { token, signal: controller.signal })
        if (!controller.signal.aborted) setState({ key, data, error: '' })
      } catch (error) {
        if (!controller.signal.aborted) setState(previous => ({
          key, data: previous.key === key ? previous.data : null, error: error.message,
        }))
      } finally {
        loading = false
      }
    }
    function whenVisible() {
      if (!document.hidden) load()
    }
    load()
    const timer = setInterval(whenVisible, 15000)
    document.addEventListener('visibilitychange', whenVisible)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', whenVisible)
    }
  }, [token, key, revision])

  async function markRead(ids) {
    setSaving(true)
    setReadError('')
    try {
      await api('/owner/notifications/read', { token, method: 'POST', body: { ids } })
      if (page.unreadOnly) setPage(previous => ({ ...previous, cursors: [] }))
      refresh()
    } catch (error) {
      setReadError(error.message)
    } finally {
      setSaving(false)
    }
  }

  return {
    data: state.key === key ? state.data : null,
    error: state.key === key ? state.error : '',
    unreadCount: state.data?.unreadCount,
    refresh, saving, readError, markRead,
    unreadOnly: page.unreadOnly,
    setUnreadOnly: unreadOnly => setPage({ unreadOnly, cursors: [] }),
    hasNewer: Boolean(before),
    newer: () => setPage(previous => ({ ...previous, cursors: previous.cursors.slice(0, -1) })),
    older: cursor => setPage(previous => ({ ...previous, cursors: [...previous.cursors, cursor] })),
  }
}

function ActivityList({ events, onRead, saving }) {
  return <ol className="monitor-events">
    {events.map(event => <li key={event.id} className={event.unread ? 'monitor-unread' : ''}>
      <span className="monitor-event-icon"><Icon name={icons[event.kind]} size={19} /></span>
      <div className="monitor-event-body">
        <div className="monitor-event-heading">
          <strong>{titles[event.kind]}</strong><StatusBadge status={event.status} />
          {event.unread && <span className="monitor-new">Unread</span>}
        </div>
        <p>{event.city} <span aria-hidden="true">·</span> {event.kind === 'received' ? 'Citizen report' : event.admin || 'City admin'}</p>
        <a className="text-link monitor-id" href={'#complaint/' + encodeURIComponent(event.tracking_id)}>{event.tracking_id}</a>
        {event.kind === 'assigned' && <p>{event.department || 'Assignment removed'}</p>}
        {event.note && <p className="monitor-note">{event.note}</p>}
        <time className="field-hint" dateTime={event.happened_at}>{pakistanTime.format(new Date(event.happened_at))} PKT</time>
      </div>
      {onRead && event.unread &&
        <button className="btn btn-secondary monitor-read" type="button" disabled={saving} onClick={() => onRead([event.id])}>
          Mark as read
        </button>}
    </li>)}
  </ol>
}

export function OwnerMonitoring({ monitor, inbox, onOpenInbox }) {
  const { data, error, refresh, saving, readError, markRead, unreadOnly, setUnreadOnly, hasNewer, newer, older } = monitor
  const alert = error && <p className="action-error owner-feedback" role="alert">{error}{' '}
    <button className="text-link" type="button" onClick={refresh}>Retry</button>
  </p>
  if (!data) return alert || <p className="field-hint" role="status">Loading complaint activity…</p>

  if (inbox) {
    const unreadOnPage = data.events.filter(event => event.unread).map(event => event.id)
    return <section className="app-panel monitor-inbox" aria-labelledby="notification-heading">
      <div className="monitor-panel-heading">
        <div><h2 id="notification-heading">Complaint notifications</h2><p>{data.unreadCount} unread</p></div>
        <button type="button" className="btn btn-secondary" disabled={saving || !unreadOnPage.length}
          onClick={() => markRead(unreadOnPage)}>Mark this page as read</button>
      </div>
      <div className="monitor-filter" aria-label="Filter notifications">
        <button className={unreadOnly ? 'btn btn-secondary' : 'btn btn-primary'} aria-pressed={!unreadOnly}
          type="button" disabled={saving} onClick={() => setUnreadOnly(false)}>All activity</button>
        <button className={unreadOnly ? 'btn btn-primary' : 'btn btn-secondary'} aria-pressed={unreadOnly}
          type="button" disabled={saving} onClick={() => setUnreadOnly(true)}>Unread only</button>
      </div>
      {alert}
      {readError && <p className="action-error" role="alert">{readError}</p>}
      {data.events.length ? <ActivityList events={data.events} onRead={markRead} saving={saving} /> :
        <p className="monitor-empty">{unreadOnly ? 'You have no unread notifications on this page.' : 'No complaint activity yet.'}</p>}
      {(hasNewer || data.nextBefore) && <nav className="monitor-filter" aria-label="Notification pages">
        {hasNewer && <button type="button" className="btn btn-secondary" disabled={saving} onClick={newer}>Newer activity</button>}
        {data.nextBefore && <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => older(data.nextBefore)}>Older activity</button>}
      </nav>}
    </section>
  }

  const totals = Object.fromEntries(statuses.map(status => [status, 0]))
  const cities = new Map()
  for (const { city_code, city, status, total } of data.counts) {
    totals[status] += total
    const counts = cities.get(city_code) ?? { city, Reported: 0, 'In Progress': 0, Resolved: 0, total: 0 }
    counts[status] += total
    counts.total += total
    cities.set(city_code, counts)
  }
  const total = Object.values(totals).reduce((sum, count) => sum + count, 0)
  const cityRows = [...cities.values()].sort((a, b) => b.total - a.total || a.city.localeCompare(b.city))
  const metrics = [
    { label: 'Total complaints', value: total, icon: 'clipboard' },
    { label: 'Reported', value: totals.Reported, icon: 'pin' },
    { label: 'In Progress', value: totals['In Progress'], icon: 'progress' },
    { label: 'Resolved', value: totals.Resolved, icon: 'check' },
  ]

  return <>
    {alert}
    <dl className="monitor-metrics" aria-label="Complaint totals">
      {metrics.map(({ label, value, icon }) => <div className="app-panel monitor-metric" key={label}>
        <span className="monitor-event-icon"><Icon name={icon === 'progress' ? 'search' : icon} size={19} /></span>
        <dt>{label}</dt><dd>{value.toLocaleString('en-PK')}</dd>
      </div>)}
    </dl>
    <div className="monitor-overview">
      <section className="app-panel" aria-labelledby="monitor-cities">
        <div className="monitor-panel-heading"><div><h2 id="monitor-cities">Complaints by city</h2><p>Current status of submitted reports</p></div></div>
        {cityRows.length ? <ul className="monitor-cities">
          {cityRows.map(city => <li key={city.city}>
            <div className="monitor-city-name"><strong>{city.city}</strong><span>{city.total.toLocaleString('en-PK')}</span></div>
            <div className="monitor-bar" aria-hidden="true">
              {statuses.map((status, index) => <span key={status} className={'monitor-segment tone-' + index}
                style={{ flexGrow: city[status] }} />)}
            </div>
            <div className="monitor-city-labels">{statuses.map((status, index) => <span key={status}>
              <span className={'monitor-key tone-' + index} />{status} {city[status]}
            </span>)}</div>
          </li>)}
        </ul> : <p className="monitor-empty">City totals will appear here when the first complaint arrives.</p>}
      </section>
      <section className="app-panel" aria-labelledby="monitor-recent">
        <div className="monitor-panel-heading">
          <div><h2 id="monitor-recent">Recent complaint activity</h2></div>
          <button className="text-link" type="button" onClick={onOpenInbox}>View all activity <Icon name="arrow" size={15} /></button>
        </div>
        {data.events.length ? <ActivityList events={data.events.slice(0, 4)} /> :
          <p className="monitor-empty">New complaints, assignments, and progress updates will appear here.</p>}
      </section>
    </div>
  </>
}
