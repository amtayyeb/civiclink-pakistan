import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import sharp from 'sharp'
import { createApp } from '../src/app.js'

test('a guest report can be tracked and updated only by an assigned city admin', async t => {
  const reports = new Map()
  const progress = new Map()
  const cities = [{ code: 'KHI', name: 'Karachi', active: true }, { code: 'LHE', name: 'Lahore', active: true }]
  const permissions = { karachi: ['KHI'], lahore: ['LHE'] }
  const services = {
    cities: async () => cities,
    categories: async () => [{ id: 'Water supply', name: 'Water supply', active: true }],
    identify: async token => ['karachi', 'lahore', 'citizen'].includes(token) ? { id: token } : null,
    adminCities: async user => permissions[user] ?? [],
    saveReport: async (row, photo) => {
      assert.equal(await sharp(photo).metadata().then(info => info.format), 'jpeg')
      const report = { ...row, status: 'Reported', created_at: '2026-12-26T09:00:00Z' }
      reports.set(row.tracking_id, report)
      return { tracking_id: row.tracking_id, status: 'Reported' }
    },
    publicReport: async id => reports.get(id),
    publicUpdates: async id => progress.get(id) ?? [],
    adminReport: async (allowed, id) => {
      const report = reports.get(id)
      return allowed.includes(report?.city_code) ? report : null
    },
    publish: async (id, actor, status, note) => {
      const report = reports.get(id)
      if (!permissions[actor].includes(report?.city_code)) return false
      const event = { status, note, created_at: '2026-12-26T10:00:00Z', author_id: actor }
      progress.set(id, [event])
      report.status = status
      return true
    },
  }
  const server = createApp({ services }).listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  function request(path, method = 'GET', body, token) {
    return fetch(base + '/api' + path, {
      method,
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
      ...(body && { body: JSON.stringify(body) }),
    })
  }

  assert.equal((await request('/health')).status, 200)
  assert.equal((await request('/locations/search', 'POST', { query: '  ' })).status, 400)
  assert.equal((await request('/locations/reverse', 'POST', { latitude: 99, longitude: 67 })).status, 400)
  assert.equal((await request('/reports', 'POST', {})).status, 400)
  assert.equal((await request('/reports/draft', 'POST', {})).status, 503)
  const fields = {
    cityCode: 'KHI', category: 'Water supply', location: 'Private exact location',
    description: 'Private citizen description', reviewed: true,
  }
  const invalid = await request('/reports', 'POST', { ...fields, photo: 'data:image/jpeg;base64,AAAA' })
  assert.equal(invalid.status, 400)
  assert.ok((await invalid.json()).fields.photo)
  const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'white' } }).png().toBuffer()
  const photo = `data:image/png;base64,${png.toString('base64')}`
  assert.equal((await request('/reports', 'POST', { ...fields, photo, reviewed: false })).status, 400)
  const pin = { latitude: 24.8607, longitude: 67.0011 }
  const created = await request('/reports', 'POST', { ...fields, photo, pin })
  assert.equal(created.status, 201)
  const id = (await created.json()).report.tracking_id
  assert.match(id, /^PK-KHI-[0-9]{4}-[A-F0-9]{30}$/)
  assert.equal(reports.get(id).owner_id, null)
  assert.equal(reports.get(id).latitude, pin.latitude)
  assert.equal(reports.get(id).longitude, pin.longitude)

  const tracking = `/reports/${id}`
  const reportUrl = `/admin/reports/${id}`
  const initial = await (await request(tracking)).json()
  assert.equal(initial.report.status, 'Reported')
  assert.equal(initial.updates.length, 1)
  for (const key of ['location', 'latitude', 'longitude', 'description', 'owner_id', 'photo_path']) {
    assert.equal(Object.hasOwn(initial.report, key), false)
  }
  assert.equal((await request(reportUrl)).status, 401)
  assert.equal((await request(reportUrl, 'GET', undefined, 'citizen')).status, 403)
  assert.equal((await request(reportUrl, 'GET', undefined, 'lahore')).status, 404)
  assert.equal((await (await request(reportUrl, 'GET', undefined, 'karachi')).json()).report.location, fields.location)
  const update = { status: 'In Progress', note: 'Inspection scheduled.' }
  assert.equal((await request(reportUrl + '/updates', 'POST', update, 'lahore')).status, 404)
  assert.equal((await request(reportUrl + '/updates', 'POST', { ...update, note: ' ' }, 'karachi')).status, 400)
  assert.equal((await request(reportUrl + '/updates', 'POST', update, 'karachi')).status, 204)
  const tracked = await (await request(tracking)).json()
  assert.equal(tracked.report.status, update.status)
  assert.equal(tracked.updates[0].note, update.note)
  assert.equal(Object.hasOwn(tracked.updates[0], 'author_id'), false)
  assert.equal(tracked.updates[1].status, 'Reported')
})

test('hosted API permits only the configured frontend browser origin', async t => {
  const origin = 'https://civiclink.example.test'
  const server = createApp({ services: {}, frontendOrigin: origin }).listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  await once(server, 'listening')
  const url = `http://127.0.0.1:${server.address().port}/api/health`
  const preflight = await fetch(url, { method: 'OPTIONS', headers: { Origin: origin } })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/)
  const outside = await fetch(url, { headers: { Origin: 'https://unrelated.example.test' } })
  assert.equal(outside.status, 403)
  assert.equal(outside.headers.get('access-control-allow-origin'), null)
  assert.equal((await fetch(url)).status, 200)
})
