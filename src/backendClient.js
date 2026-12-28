import { createClient } from '@supabase/supabase-js'
import { formatDate } from './data.js'

const projectUrl = import.meta.env.VITE_SUPABASE_URL
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const apiOrigin = import.meta.env.MODE === 'live' ? (import.meta.env.VITE_API_ORIGIN ?? '') : ''
export const supabaseAuth = projectUrl && publicKey?.startsWith('sb_publishable_')
  ? createClient(projectUrl, publicKey, { auth: { storageKey: 'civiclink-backend-session' } }).auth
  : null

export async function api(path, { token, body, method = 'GET', signal } = {}) {
  const response = await fetch(apiOrigin + '/api' + path, {
    method,
    credentials: 'omit',
    signal,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    ...(body && { body: JSON.stringify(body) }),
  }).catch(error => {
    if (signal?.aborted) throw error
    throw new Error('Could not reach the CivicLink API. Try again shortly.')
  })
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const error = new Error(data?.error ?? 'The CivicLink API did not return a valid response.')
    error.status = response.status
    error.fields = data?.fields
    throw error
  }
  return data
}

export function reportModel(report, catalog, updates = []) {
  const categoryName = catalog.allCategories.find(item => item.id === report.category)?.name ?? report.category
  return {
    id: report.tracking_id,
    cityCode: report.city_code,
    city: catalog.allCities.find(item => item.code === report.city_code)?.name ?? report.city_code,
    category: categoryName,
    title: categoryName + ' issue',
    status: report.status,
    created: report.created_at,
    updated: formatDate(report.updated_at),
    location: report.location,
    description: report.description,
    photo: report.photoUrl,
    department: report.department,
    staffId: report.staff_id,
    staff: report.staffName,
    progress: updates[0]?.note,
    ...(updates.length && { publicUpdates: updates.map(item => ({
      status: item.status, note: item.note, timestamp: item.created_at, date: formatDate(item.created_at),
    })) }),
  }
}

const guestKey = 'civiclink-backend-guest-reports'
export function guestReports() {
  try {
    const reports = JSON.parse(localStorage.getItem(guestKey))
    return Array.isArray(reports) ? reports : []
  } catch {
    return []
  }
}

export function rememberGuestReport(report) {
  try {
    localStorage.setItem(guestKey, JSON.stringify([report, ...guestReports()]))
  } catch {
    // The report is already saved by the API and remains available by tracking ID.
  }
}

export function reportBody(fields, catalog) {
  return {
    cityCode: catalog.cities.find(city => city.name === fields.city)?.code,
    category: fields.category,
    location: fields.location,
    photo: fields.photo,
  }
}
