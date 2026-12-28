import { createClient } from '@supabase/supabase-js'
import { ApiError } from './validation.js'

const summary = 'tracking_id,city_code,category,status,created_at,updated_at'
const full = `${summary},location,description,photo_path,department,staff_id`
const reportTable = 'civic_reports'
const snapshot = result => {
  if (result.error) throw result.error
  return result.data
}

export function supabaseServices(url, key) {
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const photos = db.storage.from('civic-complaint-photos')

  async function withPhoto(row) {
    if (!row) return null
    const { photo_path, ...report } = row
    const { signedUrl } = snapshot(await photos.createSignedUrl(photo_path, 300))
    return { ...report, photoUrl: signedUrl }
  }

  async function ownerOperation(name, parameters) {
    const { data, error } = await db.rpc(name, parameters)
    if (error?.code === '42501') throw new ApiError(403, 'An owner account is required.')
    if (error?.code === '23505') throw new ApiError(409, 'That code or name already exists.')
    if (error?.code === 'P0002') throw new ApiError(404, 'This catalog entry was not found.')
    if (error) throw error
    return data
  }

  return {
    async identify(token) {
      const { data, error } = await db.auth.getUser(token)
      if (error?.status >= 500 || (error && !error.status)) {
        throw new ApiError(503, 'Sign-in verification is temporarily unavailable.')
      }
      if (error || !data?.user) return null
      return { id: data.user.id }
    },

    async adminCities(userId) {
      const rows = snapshot(await db.from('civic_admin_cities').select('city_code').eq('user_id', userId))
      return rows.map(row => row.city_code)
    },

    async cities() {
      return snapshot(await db.from('civic_cities').select('code,name,active').order('name'))
    },

    async categories() {
      return snapshot(await db.from('civic_categories').select('id:name,name:display_name,active').order('display_name'))
    },

    async isOwner(userId) {
      return ownerOperation('civic_is_owner', { p_actor: userId })
    },

    async ownerOverview(userId) {
      return ownerOperation('civic_owner_overview', { p_actor: userId })
    },

    async ownerMonitor(userId, before, unreadOnly) {
      return ownerOperation('civic_owner_monitor', { p_actor: userId, p_before: before, p_unread_only: unreadOnly })
    },

    async ownerMarkActivityRead(userId, ids) {
      return ownerOperation('civic_owner_mark_activity_read', { p_actor: userId, p_ids: ids })
    },

    async ownerSetAdmin(userId, email, city, grant) {
      return ownerOperation('civic_owner_set_admin', { p_actor: userId, p_email: email, p_city: city, p_grant: grant })
    },

    async ownerSaveCity(userId, code, name, active, creating) {
      return ownerOperation('civic_owner_save_city', {
        p_actor: userId, p_code: code, p_name: name, p_active: active, p_create: creating,
      })
    },

    async ownerSaveCategory(userId, id, name, active) {
      return ownerOperation('civic_owner_save_category', { p_actor: userId, p_id: id, p_name: name, p_active: active })
    },

    async counts() {
      return snapshot(await db.rpc('civic_report_counts'))
    },

    async saveReport(report, photo) {
      snapshot(await photos.upload(report.photo_path, photo, { contentType: 'image/jpeg', upsert: false }))
      const { data, error } = await db.from(reportTable).insert(report).select(summary).single()
      if (!error) return data
      // A transport failure may leave the insert committed. Remove only after a
      // definitive database rejection, using this request's unique object path.
      if (typeof error.code === 'string' && /^23\d{3}$/.test(error.code)) {
        await photos.remove([report.photo_path]).catch(() => {})
      }
      if (error.code === '23514') throw new ApiError(409, 'The city or category changed. Reload the form and try again.')
      throw error
    },

    async publicReport(id) {
      return snapshot(await db.from(reportTable).select(summary).eq('tracking_id', id).maybeSingle())
    },

    async publicUpdates(id) {
      return snapshot(await db.from('civic_updates').select('status,note,created_at')
        .eq('tracking_id', id).order('id', { ascending: false }).limit(100))
    },

    async ownerReports(userId, { limit, offset }) {
      return snapshot(await db.from(reportTable).select(summary).eq('owner_id', userId)
        .order('created_at', { ascending: false }).order('tracking_id').range(offset, offset + limit - 1))
    },

    async ownerReport(userId, id) {
      return withPhoto(snapshot(await db.from(reportTable).select(full)
        .eq('owner_id', userId).eq('tracking_id', id).maybeSingle()))
    },

    async adminReports(cityCodes, { category, status, search, limit, offset }) {
      let query = db.from(reportTable).select(`${summary},department,staff_id`).in('city_code', cityCodes)
      if (category) query = query.eq('category', category)
      if (status) query = query.eq('status', status)
      if (search) query = query.ilike('tracking_id', `%${search}%`)
      return snapshot(await query.order('created_at', { ascending: false }).order('tracking_id')
        .range(offset, offset + limit - 1))
    },

    async adminMapReports(userId, city, after) {
      return snapshot(await db.rpc('civic_admin_map_reports', { p_actor: userId, p_city: city, p_after: after }))
    },

    async setReportPin(id, userId, latitude, longitude) {
      return snapshot(await db.rpc('civic_set_report_pin', {
        p_tracking_id: id, p_actor: userId, p_latitude: latitude, p_longitude: longitude,
      }))
    },

    async adminReport(cityCodes, id) {
      return withPhoto(snapshot(await db.from(reportTable).select(full)
        .in('city_code', cityCodes).eq('tracking_id', id).maybeSingle()))
    },

    async staff(cityCode, department) {
      return snapshot(await db.from('civic_staff').select('id,name')
        .eq('city_code', cityCode).eq('department', department).order('name'))
    },

    async assign(id, actor, department, staffId) {
      const { data, error } = await db.rpc('civic_assign_report', {
        p_tracking_id: id, p_actor: actor, p_department: department, p_staff_id: staffId,
      })
      if (error?.code === '23503') {
        throw new ApiError(400, 'Select a staff member in the complaint’s city and department.')
      }
      if (error) throw error
      return data
    },

    async publish(id, actor, status, note) {
      return snapshot(await db.rpc('civic_publish_update', {
        p_tracking_id: id, p_actor: actor, p_status: status, p_note: note,
      }))
    },
  }
}
