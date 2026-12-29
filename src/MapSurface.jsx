import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './map.css'

const cityCenters = {
  PEW: [34.0151, 71.5249], ISB: [33.6938, 73.0652], RWP: [33.5651, 73.0169],
  LHE: [31.5204, 74.3587], UET: [30.1798, 66.9750], KHI: [24.8607, 67.0011],
}
const tileUrl = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const osmAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
const attribution = import.meta.env.VITE_MAP_TILE_ATTRIBUTION || osmAttribution
const mercatorLimit = 85.051128

export const pakistanView = { bounds: [[23.5, 60.8], [37.1, 77.8]] }

export function cityView(code) {
  const center = cityCenters[code]
  return center && { center, zoom: 12 }
}

export function pinPosition(pin) {
  return [pin.latitude, pin.longitude]
}

function point(latLng) {
  const { lat, lng } = latLng.wrap()
  return {
    latitude: Number(Math.max(-mercatorLimit, Math.min(mercatorLimit, lat)).toFixed(6)),
    longitude: Number(lng.toFixed(6)),
  }
}

function createMarker({ position, label, text, style, onSelect, active }) {
  const badge = document.createElement('span')
  badge.className = 'civic-map-badge' + (active ? ' is-selected' : '')
  badge.textContent = text ?? ''
  const icon = L.divIcon({
    html: badge,
    className: 'civic-map-marker ' + (style || ''),
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  })
  const marker = L.marker(position, {
    title: label, alt: label, icon, keyboard: Boolean(onSelect), interactive: Boolean(onSelect),
    zIndexOffset: active ? 1000 : 0,
  })
  if (onSelect) {
    marker.on('click', onSelect)
    marker.on('add', () => {
      const element = marker.getElement()
      element.setAttribute('aria-label', label)
      element.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          event.stopPropagation()
          onSelect()
        }
      }
    })
  }
  return marker
}

export function MapSurface({ view = pakistanView, markers = [], label, onPick, disabled = false, editor = false }) {
  const element = useRef(null)
  const mapRef = useRef(null)
  const pickRef = useRef(null)
  const [tileError, setTileError] = useState(false)

  useEffect(() => {
    pickRef.current = disabled ? null : onPick
  }, [onPick, disabled])

  useEffect(() => {
    const map = L.map(element.current, { scrollWheelZoom: false, minZoom: 4, maxZoom: 19, worldCopyJump: true })
    mapRef.current = map
    const tiles = L.tileLayer(tileUrl, {
      attribution, maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin',
    }).addTo(map)
    tiles.on('tileerror', () => setTileError(true))
    tiles.on('tileload', () => setTileError(false))
    map.on('click', event => pickRef.current?.(point(event.latlng)))
    const resize = new ResizeObserver(() => map.invalidateSize({ animate: false }))
    resize.observe(element.current)
    return () => {
      mapRef.current = null
      resize.disconnect()
      map.remove()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (view.bounds?.length) map.fitBounds(view.bounds, { maxZoom: view.maxZoom ?? 14, padding: [28, 28], animate: false })
    else map.setView(view.center, view.zoom, { animate: false })
  }, [view])

  useEffect(() => {
    const layer = L.layerGroup(markers.map(createMarker)).addTo(mapRef.current)
    return () => layer.remove()
  }, [markers])

  return <div className="civic-map-wrap">
    <div className={'civic-map' + (editor ? ' civic-map-editor' : '')}>
      <div className="civic-map-layer" ref={element} role="region" aria-label={label} />
      {onPick && <span className="civic-map-crosshair" aria-hidden="true">+</span>}
    </div>
    {tileError && <p className="field-hint" role="status">Some map tiles could not load. Zoom or pan to try again.</p>}
    {onPick && <button type="button" className="btn btn-secondary civic-map-center" disabled={disabled}
      onClick={() => onPick(point(mapRef.current.getCenter()))}>Place pin at map center</button>}
  </div>
}

export function ReportPinPicker({ cityCode, pin, onChange, searchPlaces, lookupMessage, error, disabled }) {
  const [expanded, setExpanded] = useState(false)
  const [view, setView] = useState(() => cityView(cityCode) ?? pakistanView)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const searchRequest = useRef(null)
  const markers = React.useMemo(() => pin ? [{
    position: pinPosition(pin), label: 'Selected problem location', style: 'draft-pin', active: true,
  }] : [], [pin])

  useEffect(() => () => searchRequest.current?.abort(), [])

  async function search() {
    if (disabled || searching) return
    const text = query.trim()
    setResults(null)
    if (!text) {
      setSearchError('Enter a place, street or landmark.')
      return
    }

    setSearchError('')
    setSearching(true)
    const request = new AbortController()
    searchRequest.current = request
    try {
      const { places } = await searchPlaces(text, request.signal)
      if (!request.signal.aborted) setResults(places)
    } catch (error) {
      if (!request.signal.aborted) setSearchError(error.message)
    } finally {
      if (!request.signal.aborted) setSearching(false)
    }
  }

  return <div className="report-pin-field" id="report-pin" tabIndex={-1}>
    <div className="report-pin-heading">
      <div><strong>Map pin <span>(optional)</span></strong><p className="field-hint">Help the city team find the exact spot.</p></div>
      <button type="button" className="btn btn-secondary" aria-expanded={expanded}
        aria-controls={expanded ? 'report-pin-picker' : undefined} onClick={() => {
          if (!expanded) setView(pin ? { center: pinPosition(pin), zoom: 17 } : cityView(cityCode) ?? pakistanView)
          setExpanded(value => !value)
        }}>
        {expanded ? 'Hide map' : pin ? 'Adjust map pin' : 'Add a map pin'}
      </button>
    </div>
    {expanded && <div id="report-pin-picker">
      <div className="form-field report-map-search">
        <label htmlFor="report-map-search">Search the map</label>
        <div className="report-map-search-controls">
          <input type="search" id="report-map-search" className="form-control" maxLength={120}
            placeholder="Place, street or landmark" value={query} disabled={disabled || searching}
            onChange={event => { setQuery(event.target.value); setResults(null); setSearchError('') }}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              void search()
            }} />
          <button type="button" className="btn btn-secondary" disabled={disabled || searching} onClick={search}>Search map</button>
        </div>
        {searching && <p className="field-hint" role="status">Searching the map…</p>}
        {searchError && <p className="form-error" role="alert">{searchError}</p>}
        {results?.length === 0 && <p className="field-hint" role="status">No places found. Try a nearby landmark or a different spelling.</p>}
        {results?.length > 0 && <ul className="report-map-results" aria-label="Map search results">
          {results.map((result, index) => <li key={`${result.latitude},${result.longitude},${index}`}>
            <button type="button" disabled={disabled} onClick={() => {
              setView({ center: pinPosition(result), zoom: 16 })
              setResults(null)
            }}>{result.address}</button>
          </li>)}
        </ul>}
      </div>
      <p className="field-hint">Choose a search result to zoom in, then tap or click the exact spot. Your report goes to the city selected above.</p>
      <MapSurface label="Choose the problem location on the map" view={view} markers={markers} onPick={onChange} disabled={disabled} editor />
    </div>}
    {lookupMessage && <p className="field-hint" role="status">{lookupMessage}</p>}
    {pin && <div className="report-pin-heading">
      <p className="field-hint" role="status">Pin set at {pin.latitude.toFixed(5)}, {pin.longitude.toFixed(5)}.</p>
      <button className="text-link" type="button" disabled={disabled} onClick={() => onChange(null)}>Remove pin</button>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>
}
