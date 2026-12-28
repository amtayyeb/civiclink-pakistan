import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { ApiError } from '../src/validation.js'

export const users = [
  { id: '11111111-1111-4111-8111-111111111111', email: 'owner@civiclink.test', name: 'Local Owner', token: 'local-owner-token', confirmed: true },
  { id: '22222222-2222-4222-8222-222222222222', email: 'admin@civiclink.test', name: 'Local City Admin', token: 'local-city-token', confirmed: true },
  { id: '33333333-3333-4333-8333-333333333333', email: 'pending@civiclink.test', name: 'Unverified Citizen', token: 'local-pending-token', confirmed: false },
]

export async function ownerDatabase() {
  const db = new PGlite()
  const query = async (sql, parameters = []) => (await db.query(sql, parameters)).rows
  const photos = new Map()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key, email text unique, email_confirmed_at timestamptz);
      create schema storage;
      create table storage.buckets (
        id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
      );
    `)
    for (const filename of ['202612260001_civiclink.sql', '202612260002_civic_owner.sql', '202612260003_civic_owner_monitor.sql', '202612260004_civic_report_map.sql']) {
      await db.exec(await readFile(new URL(`../../supabase/migrations/${filename}`, import.meta.url), 'utf8'))
    }
    for (const user of users) {
      await query('insert into auth.users values ($1, $2, $3)', [user.id, user.email, user.confirmed ? new Date().toISOString() : null])
    }
    await query('insert into public.civic_owners (user_id) values ($1)', [users[0].id])
    await db.exec('set role service_role')
  } catch (error) {
    await db.close()
    throw error
  }

  const one = async (sql, parameters) => (await query(sql, parameters))[0] ?? null
  async function operation(sql, parameters) {
    try {
      return (await one(sql, parameters)).value
    } catch (error) {
      if (error.code === '42501') throw new ApiError(403, 'An owner account is required.')
      if (error.code === '23505') throw new ApiError(409, 'That code or name already exists.')
      if (error.code === 'P0002') throw new ApiError(404, 'This catalog entry was not found.')
      throw error
    }
  }

  function privatePhoto(row) {
    if (!row) return null
    const { photo_path, owner_id, ...details } = row
    return { ...details, photoUrl: photos.has(photo_path) ? `data:image/jpeg;base64,${photos.get(photo_path)}` : null }
  }

  const services = {
    identify: async token => users.find(user => user.token === token && user.confirmed) ?? null,
    cities: () => query('select code, name, active from public.civic_cities order by name'),
    categories: () => query('select name as id, display_name as name, active from public.civic_categories order by display_name'),
    counts: () => query('select * from public.civic_report_counts()'),
    adminCities: async id => (await query('select city_code from public.civic_admin_cities where user_id=$1', [id])).map(row => row.city_code),
    isOwner: id => operation('select public.civic_is_owner($1) as value', [id]),
    ownerOverview: id => operation('select public.civic_owner_overview($1) as value', [id]),
    ownerMonitor: (...params) => operation('select public.civic_owner_monitor($1,$2,$3) as value', params),
    ownerMarkActivityRead: (...params) => operation('select public.civic_owner_mark_activity_read($1,$2) as value', params),
    ownerSetAdmin: (...params) => operation('select public.civic_owner_set_admin($1,$2,$3,$4) as value', params),
    ownerSaveCity: (...params) => operation('select public.civic_owner_save_city($1,$2,$3,$4,$5) as value', params),
    ownerSaveCategory: (...params) => operation('select public.civic_owner_save_category($1,$2,$3,$4) as value', params),
    async saveReport(report, photo) {
      const row = await one(`insert into public.civic_reports
        (tracking_id, city_code, category, location, description, owner_id, photo_path, latitude, longitude)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        returning tracking_id,city_code,category,status,created_at,updated_at`,
      [report.tracking_id, report.city_code, report.category, report.location, report.description, report.owner_id, report.photo_path, report.latitude ?? null, report.longitude ?? null])
      photos.set(report.photo_path, photo.toString('base64'))
      return row
    },
    publicReport: id => one(`select tracking_id,city_code,category,status,created_at,updated_at
      from public.civic_reports where tracking_id=$1`, [id]),
    publicUpdates: id => query('select status,note,created_at from public.civic_updates where tracking_id=$1 order by id desc limit 100', [id]),
    ownerReports: (id, { limit, offset }) => query(`select tracking_id,city_code,category,status,created_at,updated_at
      from public.civic_reports where owner_id=$1 order by created_at desc limit $2 offset $3`, [id, limit, offset]),
    ownerReport: async (user, id) => privatePhoto(await one('select * from public.civic_reports where owner_id=$1 and tracking_id=$2', [user, id])),
    adminReports: (codes, options) => query(`select tracking_id,city_code,category,status,created_at,updated_at,department,staff_id
      from public.civic_reports where city_code=any($1::text[])
      and ($2::text is null or category=$2) and ($3::text is null or status=$3)
      and ($4::text is null or tracking_id ilike $4) order by created_at desc limit $5 offset $6`,
    [codes, options.category ?? null, options.status ?? null, options.search ? `%${options.search}%` : null, options.limit, options.offset]),
    adminMapReports: (...params) => query('select * from public.civic_admin_map_reports($1,$2,$3)', params),
    setReportPin: (...params) => operation('select public.civic_set_report_pin($1,$2,$3,$4) as value', params),
    adminReport: async (codes, id) => privatePhoto(await one('select * from public.civic_reports where city_code=any($1::text[]) and tracking_id=$2', [codes, id])),
    staff: (code, department) => query('select id,name from public.civic_staff where city_code=$1 and department=$2', [code, department]),
    assign: (...params) => operation('select public.civic_assign_report($1,$2,$3,$4) as value', params),
    publish: (...params) => operation('select public.civic_publish_update($1,$2,$3,$4) as value', params),
  }
  return { db, query, services }
}
