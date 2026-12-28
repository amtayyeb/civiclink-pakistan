import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import sharp from 'sharp'
import { createApp } from '../src/app.js'
import { ownerDatabase, users } from '../local-test/owner-db.js'

test('owners manage city assignments and the real database catalogs without changing history', async t => {
  const { db, query, services } = await ownerDatabase()
  t.after(() => db.close())
  const server = createApp({ services }).listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/api`
  const [owner, cityAdmin, pending] = users
  function send(path, method = 'GET', body, user) {
    return fetch(base + path, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(user && { Authorization: `Bearer ${user.token}` }),
      },
      ...(body && { body: JSON.stringify(body) }),
    })
  }
  const membership = (email, cityCode, granted) => ({ email, cityCode, granted })
  const readCatalog = async () => (await send('/catalog')).json()

  assert.equal((await send('/owner')).status, 401)
  assert.equal((await send('/owner', 'GET', undefined, cityAdmin)).status, 403)
  assert.equal((await send('/owner/cities', 'POST', { code: 'MUX', name: 'Multan', active: true }, cityAdmin)).status, 403)
  assert.equal((await send('/owner/admins', 'PUT', membership('missing@civiclink.test', 'KHI', true), owner)).status, 404)
  assert.equal((await send('/owner/admins', 'PUT', membership(pending.email, 'KHI', true), owner)).status, 409)
  assert.equal((await send('/owner/admins', 'PUT', membership(cityAdmin.email, 'XXX', true), owner)).status, 404)

  assert.equal((await send('/owner/cities', 'POST', { code: 'MUX', name: 'Multan', active: true }, owner)).status, 201)
  assert.equal((await send('/owner/cities', 'POST', { code: 'XYZ', name: 'multan', active: true }, owner)).status, 409)
  assert.equal((await send('/owner/categories', 'POST', { name: 'Sewer overflow', active: true }, owner)).status, 201)
  const firstCatalog = await readCatalog()
  assert.equal(firstCatalog.cities.find(item => item.code === 'MUX').name, 'Multan')
  const item = firstCatalog.categories.find(item => item.name === 'Sewer overflow')
  assert.ok(item?.id)
  const newAccess = await send('/owner/admins', 'PUT', membership(cityAdmin.email.toUpperCase(), 'MUX', true), owner)
  assert.equal(newAccess.status, 200)
  assert.equal((await newAccess.json()).changed, true)
  const repeat = await send('/owner/admins', 'PUT', membership(cityAdmin.email, 'MUX', true), owner)
  assert.equal((await repeat.json()).changed, false)
  assert.deepEqual((await (await send('/me', 'GET', undefined, cityAdmin)).json()).adminCities, ['MUX'])
  assert.equal((await (await send('/me', 'GET', undefined, owner)).json()).isOwner, true)

  const jpeg = await sharp({ create: { width: 12, height: 12, channels: 3, background: 'white' } }).jpeg().toBuffer()
  const fields = {
    cityCode: 'MUX', category: item.id, location: 'Sample lane', description: 'Local test report', reviewed: true,
    photo: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
  }
  const created = await send('/reports', 'POST', fields)
  assert.equal(created.status, 201)
  const id = (await created.json()).report.tracking_id
  assert.equal((await send(`/admin/reports/${id}`, 'GET', undefined, cityAdmin)).status, 200)
  assert.equal((await send(`/admin/reports/${id}`, 'GET', undefined, owner)).status, 403)
  assert.equal((await send('/admin/reports?city=KHI', 'GET', undefined, cityAdmin)).status, 403)

  const karachiPin = { latitude: 24.86, longitude: 67.01 }
  const otherCity = await send('/reports', 'POST', {
    ...fields, cityCode: 'KHI', location: 'Karachi test lane', pin: karachiPin,
  })
  assert.equal(otherCity.status, 201)
  const karachiId = (await otherCity.json()).report.tracking_id
  assert.deepEqual(await query('select latitude,longitude from public.civic_reports where tracking_id=$1', [karachiId]), [karachiPin])
  assert.equal((await send('/reports', 'POST', { ...fields, pin: { latitude: 34.01 } })).status, 400)
  assert.equal((await send('/admin/map/MUX')).status, 401)
  assert.equal((await send('/admin/map/KHI', 'GET', undefined, cityAdmin)).status, 403)
  assert.equal((await send('/admin/map/MUX', 'GET', undefined, owner)).status, 403)

  const readMap = async () => (await (await send('/admin/map/MUX', 'GET', undefined, cityAdmin)).json()).reports
  const [unpinned] = await readMap()
  assert.equal(unpinned.tracking_id, id)
  assert.equal(unpinned.location, fields.location)
  assert.equal(unpinned.latitude, null)
  assert.equal((await send(`/admin/reports/${id}/pin`, 'PATCH', {}, cityAdmin)).status, 400)
  assert.equal((await send(`/admin/reports/${karachiId}/pin`, 'PATCH', { pin: karachiPin }, cityAdmin)).status, 404)

  for (const latitude of [30.19, 30.2]) {
    const pin = { latitude, longitude: 71.47 }
    assert.equal((await send(`/admin/reports/${id}/pin`, 'PATCH', { pin }, cityAdmin)).status, 204)
    const mapped = await readMap()
    assert.equal(mapped.length, 1)
    assert.equal(mapped[0].latitude, pin.latitude)
    assert.equal(mapped[0].longitude, pin.longitude)
  }

  const publicReport = (await (await send(`/reports/${karachiId}`)).json()).report
  assert.ok(!('latitude' in publicReport) && !('longitude' in publicReport) && !('location' in publicReport))
  const publicMap = await (await send('/city-map')).json()
  assert.ok(publicMap.cities.every(city => !('latitude' in city) && !('longitude' in city) && !('reports' in city)))

  assert.equal((await send(`/owner/categories/${item.id}`, 'PATCH', { name: 'Sewer backup', active: true }, owner)).status, 204)
  const renamed = (await readCatalog()).categories.find(category => category.id === item.id)
  assert.equal(renamed.name, 'Sewer backup')
  assert.equal((await send(`/owner/categories/${item.id}`, 'PATCH', { name: 'Sewer backup', active: false }, owner)).status, 204)
  assert.equal((await readCatalog()).categories.some(category => category.id === item.id), false)
  assert.equal((await send('/reports', 'POST', fields)).status, 400)
  assert.equal((await send('/owner/cities/MUX', 'PATCH', { name: 'Multan', active: false }, owner)).status, 204)
  assert.equal((await readCatalog()).cities.some(city => city.code === 'MUX'), false)
  assert.equal((await send('/reports', 'POST', { ...fields, category: 'Water supply' })).status, 400)
  assert.equal((await send('/owner/admins', 'PUT', membership(cityAdmin.email, 'MUX', true), owner)).status, 409)

  assert.equal((await (await send(`/reports/${id}`)).json()).report.category, item.id)
  assert.equal((await send(`/admin/reports/${id}`, 'GET', undefined, cityAdmin)).status, 200)
  assert.equal((await send('/owner/monitor')).status, 401)
  assert.equal((await send('/owner/monitor', 'GET', undefined, cityAdmin)).status, 403)
  assert.equal((await send('/owner/monitor?before=9999999999999999999', 'GET', undefined, owner)).status, 400)
  assert.equal((await send('/owner/notifications/read', 'POST', { ids: [] }, owner)).status, 400)

  const assigned = { department: 'Public Works', staffId: null }
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal((await send(`/admin/reports/${id}/assignment`, 'PATCH', assigned, cityAdmin)).status, 204)
  }
  const progress = { status: 'In Progress', note: 'The city team is inspecting the issue.' }
  assert.equal((await send(`/admin/reports/${id}/updates`, 'POST', progress, cityAdmin)).status, 204)
  const tracking = await (await send(`/reports/${id}`)).json()
  assert.equal(tracking.report.status, progress.status)
  assert.ok(tracking.updates.some(update => update.note === progress.note))

  const monitor = await (await send('/owner/monitor', 'GET', undefined, owner)).json()
  assert.equal(monitor.unreadCount, 4)
  assert.deepEqual(monitor.events.map(event => event.kind), ['progress', 'assigned', 'received', 'received'])
  assert.deepEqual(monitor.counts.find(city => city.city_code === 'MUX'), { city: 'Multan', city_code: 'MUX', status: 'In Progress', total: 1 })
  const [latest, assignment, otherSubmission, submission] = monitor.events
  assert.equal(latest.admin, cityAdmin.email)
  assert.equal(latest.tracking_id, id)
  assert.equal(latest.city, 'Multan')
  assert.equal(latest.note, progress.note)
  assert.ok(latest.happened_at)
  assert.equal(assignment.department, 'Public Works')
  assert.equal(submission.admin, null)
  for (const event of monitor.events) {
    for (const key of ['description', 'location', 'photo_path', 'owner_id']) assert.ok(!(key in event))
  }
  assert.equal((await send('/owner/notifications/read', 'POST', { ids: [latest.id] }, cityAdmin)).status, 403)
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal((await send('/owner/notifications/read', 'POST', { ids: [latest.id] }, owner)).status, 204)
  }
  const unread = await (await send('/owner/monitor?unread=true', 'GET', undefined, owner)).json()
  assert.equal(unread.unreadCount, 3)
  assert.deepEqual(unread.events.map(event => event.id), [assignment.id, otherSubmission.id, submission.id])
  const older = await (await send('/owner/monitor?before=' + assignment.id, 'GET', undefined, owner)).json()
  assert.deepEqual(older.events.map(event => event.id), [otherSubmission.id, submission.id])

  const revoked = await send('/owner/admins', 'PUT', membership(cityAdmin.email, 'MUX', false), owner)
  assert.equal((await revoked.json()).changed, true)
  assert.equal((await send(`/admin/reports/${id}`, 'GET', undefined, cityAdmin)).status, 403)
  assert.equal((await send(`/reports/${id}`)).status, 200)
  assert.deepEqual((await (await send('/me', 'GET', undefined, cityAdmin)).json()).adminCities, [])

  const panel = await (await send('/owner', 'GET', undefined, owner)).json()
  assert.equal(panel.memberships.length, 0)
  assert.deepEqual(panel.audit.map(item => item.action).reverse(), [
    'city_added', 'category_added', 'admin_granted', 'category_updated',
    'category_updated', 'city_updated', 'admin_revoked',
  ])

  await assert.rejects(query('select user_id from public.civic_owners'), { code: '42501' })
  await assert.rejects(query('update public.civic_reports set city_code=$1 where tracking_id=$2', [null, id]), { code: '23502' })
  await db.exec('set role authenticated')
  await assert.rejects(query('select public.civic_owner_overview($1)', [owner.id]), { code: '42501' })
  await assert.rejects(query('select * from public.civic_report_activity'), { code: '42501' })
  await assert.rejects(query('select public.civic_owner_monitor($1, null, false)', [owner.id]), { code: '42501' })
  await assert.rejects(query('select * from public.civic_admin_map_reports($1, $2, null)', [cityAdmin.id, 'MUX']), { code: '42501' })
})
