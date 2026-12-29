import { ApiError } from './validation.js'

const pakistanBounds = '60.8,23.5,77.8,37.1'

function place(feature) {
  const { properties, geometry } = feature ?? {}
  if (properties?.countrycode?.toUpperCase() !== 'PK' || geometry?.type !== 'Point') return null
  const [longitude, latitude] = geometry.coordinates ?? []
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null

  const street = [properties.housenumber, properties.street].filter(Boolean).join(' ')
  const parts = [properties.name, street, properties.locality, properties.district, properties.city,
    properties.county, properties.state]
  const address = [...new Set(parts.filter(Boolean))].join(', ')
  return address ? { address, latitude, longitude } : null
}

async function lookup(path, params) {
  try {
    const base = (process.env.PHOTON_GEOCODER_URL || 'https://photon.komoot.io').replace(/\/+$/, '')
    const url = new URL(`${base}/${path}`)
    url.search = new URLSearchParams(params)
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'error' })
    if (!response.ok) throw new Error('Place lookup failed.')
    const { features } = await response.json()
    return features.map(place).filter(Boolean)
  } catch {
    throw new ApiError(503, 'Map address lookup is unavailable. Try again or enter the location manually.')
  }
}

export function searchLocations(query) {
  return lookup('api', { q: query, countrycode: 'PK', bbox: pakistanBounds, limit: 5 })
}

export async function addressAt({ latitude, longitude }) {
  const [result] = await lookup('reverse', { lat: latitude, lon: longitude, radius: 1, limit: 1 })
  return result?.address ?? null
}
