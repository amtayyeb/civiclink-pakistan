import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('the migration protects data and enforces city assignment and atomic progress updates', async t => {
  const db = new PGlite()
  t.after(() => db.close())
  // The hosted Supabase services already own these schemas and roles.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create schema storage;
    create table storage.buckets (
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
  `)
  const migration = await readFile(new URL('../../supabase/migrations/202612260001_civiclink.sql', import.meta.url), 'utf8')
  await db.exec(migration)
  const admin = '11111111-1111-4111-8111-111111111111'
  const other = '22222222-2222-4222-8222-222222222222'
  const kh = 'PK-KHI-2026-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
  const staff = '33333333-3333-4333-8333-333333333333'
  await db.query('insert into auth.users (id) values ($1), ($2)', [admin, other])
  await db.query("insert into public.civic_admin_cities values ($1, 'KHI'), ($2, 'LHE')", [admin, other])
  await db.query("insert into public.civic_staff values ($1, 'LHE', 'Water Services', 'Test Staff')", [staff])
  assert.equal((await db.query("select public from storage.buckets where id = 'civic-complaint-photos'")).rows[0].public, false)

  await db.exec('set role anon')
  await assert.rejects(db.query('select * from public.civic_reports'), { code: '42501' })
  await assert.rejects(db.query('select * from public.civic_report_counts()'), { code: '42501' })
  await db.exec('set role authenticated')
  await assert.rejects(db.query('select * from public.civic_admin_cities'), { code: '42501' })

  await db.exec('set role service_role')
  await db.query(`
    insert into public.civic_reports (tracking_id, city_code, category, location, description, photo_path)
    values ($1, 'KHI', 'Water supply', 'Test street', 'Test report', 'photo.jpg')
  `, [kh])
  const publish = (actor, status, note) => db.query(
    'select public.civic_publish_update($1, $2, $3, $4) as updated', [kh, actor, status, note],
  )
  assert.equal((await publish(other, 'In Progress', 'Unassigned official')).rows[0].updated, false)
  assert.equal((await publish(admin, 'In Progress', 'Inspection scheduled')).rows[0].updated, true)
  await assert.rejects(publish(admin, 'Resolved', '   '), { code: '23514' })
  const report = await db.query('select status from public.civic_reports where tracking_id = $1', [kh])
  assert.equal(report.rows[0].status, 'In Progress')
  assert.equal((await db.query('select note from public.civic_updates')).rows.length, 1)
  const assign = (actor, staffId) => db.query(
    "select public.civic_assign_report($1, $2, 'Water Services', $3) as assigned", [kh, actor, staffId],
  )
  assert.equal((await assign(other, null)).rows[0].assigned, false)
  await assert.rejects(assign(admin, staff), { code: '23503' })
  assert.equal((await assign(admin, null)).rows[0].assigned, true)
})
