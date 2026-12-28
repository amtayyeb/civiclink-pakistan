import React, { useMemo, useState } from 'react'
import { cities, statuses } from './data.js'
import { MapSurface, cityView, pakistanView } from './MapSurface.jsx'
import { Field, Icon, PageHeading, StatusBadge } from './ui.jsx'

const demoCities = Object.entries(cities).map(([name, code]) => ({ name, code }))

export function CityMap({ complaints = [], cityCounts, adminAccess = false }) {
  const [cityCode, setCityCode] = useState('')
  const [status, setStatus] = useState('')
  const availableCities = cityCounts ?? demoCities
  const matchingStatus = complaints.filter(report => !status || report.status === status)
  const cityRows = availableCities.map(city => ({
    ...city,
    total: cityCounts ? (status ? city.counts[status] ?? 0 : Object.values(city.counts).reduce((sum, count) => sum + count, 0)) :
      matchingStatus.filter(report => report.city === city.name).length,
  }))
  const selected = cityRows.find(city => city.code === cityCode)
  const visible = matchingStatus.filter(report => !selected || report.city === selected.name)
  const total = selected?.total ?? cityRows.reduce((sum, city) => sum + city.total, 0)
  const view = useMemo(() => cityView(cityCode) ?? pakistanView, [cityCode])

  function reset() {
    setCityCode('')
    setStatus('')
  }

  const markers = cityRows.flatMap(city => {
    const position = cityView(city.code)?.center
    return position ? [{
      position, label: city.name + ', ' + city.total + ' reports', text: city.total, active: city.code === cityCode,
      onSelect: () => setCityCode(city.code),
    }] : []
  })

  return <div className="app-page">
    <div className="container map-page">
      <PageHeading title="City map">See complaint totals by city and filter by status.</PageHeading>
      {adminAccess && <p><a className="text-link" href="#admin/map">Open your admin complaint map <Icon name="arrow" size={16} /></a></p>}
      <div className="app-panel map-filters">
        <Field as="select" label="City" id="map-city" value={cityCode} onChange={event => setCityCode(event.target.value)}>
          <option value="">All cities</option>
          {cityRows.map(city => <option key={city.code} value={city.code}>{city.name}</option>)}
        </Field>
        <Field as="select" label="Status" id="map-status" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {statuses.map(item => <option key={item}>{item}</option>)}
        </Field>
        <button className="btn btn-secondary" type="button" onClick={reset}>Reset filters</button>
      </div>
      <div className="map-grid">
        <section className="app-panel map-panel" aria-labelledby="map-panel-title">
          <div className="map-panel-title"><h2 id="map-panel-title">{selected?.name ?? 'Pakistan'}</h2></div>
          <MapSurface view={view} markers={markers} label="Map of city complaint totals" />
          <p className="map-caption"><Icon name="pin" size={17} /> Select a city marker or use the city list.</p>
        </section>
        <section className="app-panel map-results" aria-labelledby="map-results-title">
          <h2 id="map-results-title">{selected?.name ?? 'All cities'}</h2>
          <p className="map-count" role="status">{total} {total === 1 ? 'report' : 'reports'}</p>
          {cityCounts ? <>
            <p className="field-hint">To see a specific complaint, <a className="text-link" href="#track">track it by ID</a>.</p>
            {!selected && <ul className="map-report-list">
              {cityRows.map(city => <li key={city.code}><button className="text-link" type="button"
                onClick={() => setCityCode(city.code)}>{city.name} ({city.total})</button></li>)}
            </ul>}
          </> :
          visible.length ? <ul className="map-report-list">
            {visible.map(report => <li key={report.id}>
              <div className="map-report-meta"><span>{report.city} · {report.category}</span><StatusBadge status={report.status} /></div>
              <a className="text-link" href={'#complaint/' + report.id}>{report.title} <Icon name="arrow" size={16} /></a>
            </li>)}
          </ul> : <div className="map-empty">
            <p>No reports match these filters.</p>
            <button className="btn btn-secondary" type="button" onClick={reset}>Show all reports</button>
          </div>}
        </section>
      </div>
    </div>
  </div>
}
