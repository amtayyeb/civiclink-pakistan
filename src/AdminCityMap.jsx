import React, { useEffect, useMemo, useRef, useState } from 'react'
import { AdminNav } from './AdminDashboard.jsx'
import { MapSurface, cityView, pakistanView, pinPosition } from './MapSurface.jsx'
import { api } from './backendClient.js'
import { Field, Icon, PageHeading, StatusBadge } from './ui.jsx'

async function loadCityReports(cityCode, token, signal) {
  const reports = []
  let cursor = null
  do {
    const suffix = cursor ? '?after=' + encodeURIComponent(cursor) : ''
    const page = await api('/admin/map/' + encodeURIComponent(cityCode) + suffix, { token, signal })
    reports.push(...page.reports)
    cursor = page.nextAfter
  } while (cursor)
  return reports
}

function hasPin(report) {
  return Number.isFinite(report.latitude) && Number.isFinite(report.longitude)
}

function CityComplaintsMap({ city, categories, token }) {
  const [reports, setReports] = useState([])
  const [request, setRequest] = useState({ loading: true, error: '' })
  const [revision, setRevision] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [focus, setFocus] = useState(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState({ message: '', error: '' })
  const selected = reports.find(report => report.tracking_id === selectedId)
  const mapPanel = useRef(null)
  const chosenCityView = useMemo(() => cityView(city.code), [city.code])

  useEffect(() => {
    const controller = new AbortController()
    loadCityReports(city.code, token, controller.signal).then(rows => {
      if (controller.signal.aborted) return
      setReports(rows)
      setRequest({ loading: false, error: '' })
    }).catch(error => {
      if (!controller.signal.aborted) {
        setReports([])
        setRequest({ loading: false, error: error.message })
      }
    })
    return () => controller.abort()
  }, [city.code, token, revision])

  function selectReport(report) {
    setSelectedId(report.tracking_id)
    setFocus(hasPin(report) ? report : null)
    setEditing(false)
    setFeedback({ message: '', error: '' })
  }

  function beginEdit() {
    setDraft(hasPin(selected) ? { latitude: selected.latitude, longitude: selected.longitude } : null)
    setEditing(true)
    setFeedback({ message: '', error: '' })
    mapPanel.current?.scrollIntoView({ block: 'nearest' })
  }

  function pick(pin) {
    setDraft(pin)
    setFeedback({ message: '', error: '' })
  }

  async function savePin() {
    if (!draft) {
      setFeedback({ message: '', error: 'Choose the location on the map first.' })
      return
    }
    setSaving(true)
    try {
      await api('/admin/reports/' + encodeURIComponent(selectedId) + '/pin', {
        token, method: 'PATCH', body: { pin: draft },
      })
      setReports(previous => previous.map(report => report.tracking_id === selectedId ? { ...report, ...draft } : report))
      setFocus(draft)
      setEditing(false)
      setFeedback({ message: 'Complaint pin saved.', error: '' })
    } catch (error) {
      setFeedback({ message: '', error: error.message })
    } finally {
      setSaving(false)
    }
  }

  const view = useMemo(() => {
    if (focus) return { center: pinPosition(focus), zoom: 17 }
    const bounds = reports.filter(hasPin).map(pinPosition)
    if (chosenCityView && bounds.length) return { bounds: [chosenCityView.center, ...bounds], maxZoom: chosenCityView.zoom }
    if (chosenCityView) return chosenCityView
    return bounds.length ? { bounds } : pakistanView
  }, [focus, chosenCityView, reports])

  const pinned = reports.filter(hasPin)
  const groups = new Map()
  for (const report of pinned) {
    if (editing && report.tracking_id === selectedId) continue
    const key = report.latitude + ',' + report.longitude
    const group = groups.get(key) ?? []
    group.push(report)
    groups.set(key, group)
  }
  const markers = [...groups.values()].map(group => {
    const report = group.find(item => item.tracking_id === selectedId) ?? group[0]
    return {
      position: pinPosition(report),
      label: group.length === 1 ? report.location : group.length + ' complaints at ' + report.location,
      text: group.length > 1 ? group.length : '',
      style: 'complaint-pin',
      active: group.some(item => item.tracking_id === selectedId),
      onSelect: editing || saving ? undefined : () => selectReport(report),
    }
  })
  if (editing && draft) {
    markers.push({ position: pinPosition(draft), label: 'Unsaved complaint pin', style: 'draft-pin', active: true })
  }

  return <div className="map-grid admin-map-grid">
    <section className="app-panel map-panel" ref={mapPanel} aria-labelledby="admin-map-location">
      <div className="map-panel-title">
        <h2 id="admin-map-location">{city.name} map</h2>
        <p>{pinned.length} pinned <span aria-hidden="true">·</span> {reports.length - pinned.length} without pins</p>
      </div>
      {editing && <p className="map-caption" role="status"><Icon name="pin" size={17} /> Tap or click the correct spot for {selected.location}.</p>}
      <MapSurface view={view} markers={markers} label={'Complaint locations in ' + city.name}
        onPick={editing ? pick : undefined} disabled={saving} editor={editing} />
      {!editing && <p className="map-caption"><Icon name="pin" size={17} /> Select a pin or complaint to see its location.</p>}
    </section>
    <section className="app-panel map-results" aria-labelledby="admin-map-reports">
      <h2 id="admin-map-reports">{city.name} complaints</h2>
      <p className="map-count" role="status">{request.loading ? 'Loading complaints…' : reports.length + (reports.length === 1 ? ' complaint' : ' complaints')}</p>
      {request.error && <p className="action-error" role="alert">{request.error}{' '}
        <button type="button" className="text-link" onClick={() => {
          setRequest({ loading: true, error: '' })
          setRevision(value => value + 1)
        }}>Retry</button>
      </p>}
      {selected && <article className="map-selection">
        <h3>{selected.location}</h3>
        <p>{categories.find(category => category.id === selected.category)?.name ?? selected.category}</p>
        <p><StatusBadge status={selected.status} /></p>
        <p className="map-selection-id">{selected.tracking_id}</p>
        {editing && <p className="field-hint" role="status">{draft ?
          'Pin at ' + draft.latitude.toFixed(5) + ', ' + draft.longitude.toFixed(5) : 'Choose the complaint location on the map.'}</p>}
        <div className="map-actions">
          {editing ? <>
            <button type="button" className="btn btn-primary" disabled={saving}
              onClick={savePin}>{saving ? 'Saving…' : 'Save pin'}</button>
            <button type="button" className="btn btn-secondary" disabled={saving}
              onClick={() => { setEditing(false); setFeedback({ message: '', error: '' }) }}>Cancel</button>
          </> : <>
            <button type="button" className="btn btn-secondary" onClick={beginEdit}>{hasPin(selected) ? 'Correct pin' : 'Set pin'}</button>
            <a className="text-link" href={'#admin/report/' + encodeURIComponent(selected.tracking_id)}>Open complaint</a>
          </>}
        </div>
        {feedback.message && <p className="save-feedback" role="status">{feedback.message}</p>}
        {feedback.error && <p className="action-error" role="alert">{feedback.error}</p>}
      </article>}
      {!request.loading && !request.error && !reports.length && <p className="field-hint">No complaints have been submitted in this city.</p>}
      <ul className="map-report-list admin-map-list">
        {reports.map(report => <li key={report.tracking_id}>
          <button type="button" className="map-report-choice" onClick={() => selectReport(report)}
            aria-pressed={selectedId === report.tracking_id} disabled={editing || saving}>
            <strong>{report.location}</strong>
            <span><StatusBadge status={report.status} /> <small>{hasPin(report) ? 'Pinned' : 'No pin yet'}</small></span>
            <small className="map-selection-id">{report.tracking_id}</small>
          </button>
        </li>)}
      </ul>
    </section>
  </div>
}

export function AdminCityMap({ admin, cities, categories, token }) {
  const [cityCode, setCityCode] = useState(cities[0]?.code)
  const city = cities.find(item => item.code === cityCode) ?? cities[0]
  if (!city) return null

  return <div className="app-page"><div className="container admin-map-page">
    <div className="admin-layout">
      <AdminNav admin={admin} section="map" connected />
      <div className="admin-map-content">
        <PageHeading title="Complaint map">View addresses and manage complaint pins in your assigned cities.</PageHeading>
        <div className="app-panel admin-city-filter">
          <Field as="select" label="City" id="admin-map-city" value={city.code} onChange={event => setCityCode(event.target.value)}>
            {cities.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
          </Field>
        </div>
        <CityComplaintsMap key={city.code} city={city} categories={categories} token={token} />
      </div>
    </div>
  </div></div>
}
