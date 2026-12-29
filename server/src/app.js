import { randomBytes } from 'node:crypto'
import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { addressAt, searchLocations } from './geocoding.js'
import {
  ApiError, choice, departments, mapCoordinates, normalizedPhoto, pagination, requiredText, statuses, trackingId,
} from './validation.js'

const received = 'Complaint received. A city official will review it shortly.'

function activityId(value) {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n
}

function limiter(limit, windowMs) {
  return rateLimit({
    limit, windowMs, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: 'Too many requests. Try again later.' }),
  })
}

export function createApp({ services, generateDraft, logger = console, frontendOrigin, sameOrigin = false, trustProxy = 0 }) {
  const app = express()
  app.disable('x-powered-by')
  if (trustProxy) app.set('trust proxy', trustProxy)
  app.use(helmet())
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const origin = req.get('origin')
    if (sameOrigin && origin && origin !== `https://${req.get('host')}`) {
      return res.status(403).json({ error: 'This website is not configured to use the API.' })
    }
    if (frontendOrigin) {
      res.vary('Origin')
      if (origin && origin !== frontendOrigin) return res.status(403).json({ error: 'This website is not configured to use the API.' })
      if (origin === frontendOrigin) {
        res.set('Access-Control-Allow-Origin', frontendOrigin)
        if (req.method === 'OPTIONS') {
          res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
          res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
          res.set('Access-Control-Max-Age', '600')
          return res.status(204).end()
        }
      }
    }
    next()
  })
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))
  app.use('/api', limiter(150, 60_000))

  const auth = async (req, _res, next) => {
    const authorization = req.get('authorization')
    if (authorization) {
      const token = /^Bearer ([^\s,]+)$/i.exec(authorization)?.[1]
      req.user = token && await services.identify(token)
      if (!req.user) throw new ApiError(401, 'Sign in again to continue.')
    }
    next()
  }
  const member = (req, _res, next) => {
    if (!req.user) throw new ApiError(401, 'Sign in to continue.')
    next()
  }
  const admin = async (req, _res, next) => {
    req.cityCodes = await services.adminCities(req.user.id)
    if (!req.cityCodes.length) throw new ApiError(403, 'A city admin account is required.')
    next()
  }

  const owner = async (req, _res, next) => {
    if (!await services.isOwner(req.user.id)) throw new ApiError(403, 'An owner account is required.')
    next()
  }

  const withPhotoBody = express.json({ limit: '6mb' })
  const smallBody = express.json({ limit: '12kb' })
  const uploadLimit = limiter(12, 15 * 60_000)
  const notFound = () => new ApiError(404, 'Complaint not found.')

  async function issue(body) {
    const [cities, categories] = await Promise.all([services.cities(), services.categories()])
    const cityCode = choice(body?.cityCode, 'city', cities.filter(city => city.active).map(city => city.code))
    const category = choice(body?.category, 'category', categories.filter(item => item.active).map(item => item.id))
    const location = requiredText(body, 'location', 'the problem location', 140)
    return { cityCode, category, location }
  }

  app.get('/api/catalog', async (_req, res) => {
    const [allCities, allCategories] = await Promise.all([services.cities(), services.categories()])
    const cities = allCities.filter(city => city.active)
    const categories = allCategories.filter(item => item.active)
    res.json({ cities, allCities, categories, allCategories, departments, statuses, aiDrafts: Boolean(generateDraft) })
  })

  app.use('/api/locations', limiter(24, 60_000))
  app.post('/api/locations/search', smallBody, async (req, res) => {
    const query = requiredText(req.body, 'query', 'a place to search for', 120)
    res.json({ places: await searchLocations(query) })
  })
  app.post('/api/locations/reverse', smallBody, async (req, res) => {
    const pin = mapCoordinates(req.body ?? {})
    res.json({ address: await addressAt(pin) })
  })

  app.get('/api/city-map', async (_req, res) => {
    const [cities, rows] = await Promise.all([services.cities(), services.counts()])
    const byCity = cities.map(city => ({
      ...city,
      counts: Object.fromEntries(statuses.map(status => [
        status, Number(rows.find(row => row.city_code === city.code && row.status === status)?.total ?? 0),
      ])),
    }))
    res.json({ cities: byCity })
  })

  app.post('/api/reports/draft', uploadLimit, withPhotoBody, async (req, res) => {
    if (!generateDraft) throw new ApiError(503, 'AI drafting is unavailable. You can write the description manually.')
    const fields = await issue(req.body)
    const photo = await normalizedPhoto(req.body.photo)
    res.json({ description: await generateDraft(fields, photo) })
  })

  app.post('/api/reports', uploadLimit, auth, withPhotoBody, async (req, res) => {
    const { cityCode, category, location } = await issue(req.body)
    const description = requiredText(req.body, 'description', 'the complaint description', 1500)
    const coordinates = req.body?.pin == null ? {} : mapCoordinates(req.body.pin)
    if (req.body.reviewed !== true) {
      throw new ApiError(400, 'Confirm that you reviewed the complaint.', { reviewed: 'Review the description before submitting.' })
    }
    const photo = await normalizedPhoto(req.body.photo)
    const id = `PK-${cityCode}-${new Date().getUTCFullYear()}-${randomBytes(15).toString('hex').toUpperCase()}`
    const report = await services.saveReport({
      tracking_id: id, city_code: cityCode, category, location, description,
      owner_id: req.user?.id ?? null, photo_path: `${id}/photo.jpg`, ...coordinates,
    }, photo)
    res.status(201).json({ report })
  })

  app.get('/api/reports/:id', async (req, res) => {
    const id = trackingId(req.params.id)
    const report = await services.publicReport(id)
    if (!report) throw notFound()
    const updates = await services.publicUpdates(id)
    res.json({
      report: {
        tracking_id: report.tracking_id, city_code: report.city_code, category: report.category,
        status: updates[0]?.status ?? report.status, created_at: report.created_at,
        updated_at: updates[0]?.created_at ?? report.updated_at,
      },
      updates: [
        ...updates.map(({ status, note, created_at }) => ({ status, note, created_at })),
        { status: 'Reported', note: received, created_at: report.created_at },
      ],
    })
  })

  app.use('/api/me', auth, member)
  app.get('/api/me', async (req, res) => {
    const [adminCities, isOwner] = await Promise.all([
      services.adminCities(req.user.id), services.isOwner(req.user.id),
    ])
    res.json({ id: req.user.id, adminCities, isOwner })
  })
  app.get('/api/me/reports', async (req, res) => {
    res.json({ reports: await services.ownerReports(req.user.id, pagination(req.query)) })
  })
  app.get('/api/me/reports/:id', async (req, res) => {
    const report = await services.ownerReport(req.user.id, trackingId(req.params.id))
    if (!report) throw notFound()
    res.json({ report })
  })

  app.use('/api/admin', auth, member, admin)
  app.get('/api/admin/reports', async (req, res) => {
    const { city, category, status, search } = req.query
    if (city && !req.cityCodes.includes(city)) throw new ApiError(403, 'You do not manage that city.')
    if (category) choice(category, 'category', (await services.categories()).map(item => item.id))
    if (status) choice(status, 'status', statuses)
    if (search && (typeof search !== 'string' || !/^[a-z0-9-]{1,43}$/i.test(search))) {
      throw new ApiError(400, 'Search using part or all of a complaint ID.')
    }
    const reports = await services.adminReports(city ? [city] : req.cityCodes, {
      category, status, search, ...pagination(req.query),
    })
    res.json({ reports })
  })
  app.get('/api/admin/map/:city', async (req, res) => {
    const { city } = req.params
    if (!req.cityCodes.includes(city)) throw new ApiError(403, 'You do not manage that city.')
    const { after } = req.query
    if (after !== undefined && typeof after !== 'string') throw new ApiError(400, 'Select a valid map page.')
    const rows = await services.adminMapReports(req.user.id, city, after ? trackingId(after) : null)
    const reports = rows.slice(0, 200)
    res.json({ reports, nextAfter: rows.length > reports.length ? reports.at(-1).tracking_id : null })
  })
  app.patch('/api/admin/reports/:id/pin', smallBody, async (req, res) => {
    if (!req.body?.pin) throw new ApiError(400, 'Select a location on the map before saving.')
    const { latitude, longitude } = mapCoordinates(req.body.pin)
    if (!await services.setReportPin(trackingId(req.params.id), req.user.id, latitude, longitude)) throw notFound()
    res.status(204).end()
  })
  app.get('/api/admin/reports/:id', async (req, res) => {
    const report = await services.adminReport(req.cityCodes, trackingId(req.params.id))
    if (!report) throw notFound()
    res.json({ report })
  })
  app.get('/api/admin/staff', async (req, res) => {
    const city = choice(req.query.city, 'city', req.cityCodes)
    const department = choice(req.query.department, 'department', departments)
    res.json({ staff: await services.staff(city, department) })
  })
  app.patch('/api/admin/reports/:id/assignment', smallBody, async (req, res) => {
    const id = trackingId(req.params.id)
    const department = choice(req.body?.department, 'department', departments)
    const staffId = req.body?.staffId ?? null
    if (staffId !== null && (typeof staffId !== 'string' ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(staffId))) {
      throw new ApiError(400, 'Select a valid staff member.')
    }
    if (!await services.assign(id, req.user.id, department, staffId)) throw notFound()
    res.status(204).end()
  })
  app.post('/api/admin/reports/:id/updates', smallBody, async (req, res) => {
    const id = trackingId(req.params.id)
    const status = choice(req.body?.status, 'status', statuses)
    const note = requiredText(req.body, 'note', 'a public progress note', 600)
    if (!await services.publish(id, req.user.id, status, note)) throw notFound()
    res.status(204).end()
  })

  function cityCode(value) {
    if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) {
      throw new ApiError(400, 'Use a three-letter city code, for example MUX.')
    }
    return value
  }

  function boolean(value, label) {
    if (typeof value !== 'boolean') throw new ApiError(400, `Set ${label} to true or false.`)
    return value
  }

  app.use('/api/owner', auth, member, owner)
  app.get('/api/owner', async (req, res) => {
    const [overview, cities, categories] = await Promise.all([
      services.ownerOverview(req.user.id), services.cities(), services.categories(),
    ])
    res.json({ ...overview, cities, categories })
  })
  app.get('/api/owner/monitor', async (req, res) => {
    const { before, unread } = req.query
    if ((before !== undefined && !activityId(before)) ||
        (unread !== undefined && !['true', 'false'].includes(unread))) {
      throw new ApiError(400, 'Select a valid notification page or filter.')
    }
    res.json(await services.ownerMonitor(req.user.id, before ?? null, unread === 'true'))
  })
  app.post('/api/owner/notifications/read', smallBody, async (req, res) => {
    const ids = req.body?.ids
    if (!Array.isArray(ids) || !ids.length || ids.length > 24 || !ids.every(activityId)) {
      throw new ApiError(400, 'Select one to 24 valid notifications.')
    }
    await services.ownerMarkActivityRead(req.user.id, ids)
    res.sendStatus(204)
  })
  app.put('/api/owner/admins', smallBody, async (req, res) => {
    const email = requiredText(req.body, 'email', 'the user email', 254).toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'Enter a valid email address.')
    const city = cityCode(req.body?.cityCode)
    const granted = boolean(req.body?.granted, 'granted')
    const result = await services.ownerSetAdmin(req.user.id, email, city, granted)
    const messages = {
      unknown_account: [404, 'This email does not have a Supabase account. Ask the person to sign up first.'],
      unverified_account: [409, 'The person needs to confirm their email before getting admin access.'],
      unknown_city: [404, 'This city does not exist.'],
      inactive_city: [409, 'Reactivate the city before adding an admin.'],
    }
    if (Object.hasOwn(messages, result)) throw new ApiError(...messages[result])
    res.json({ changed: result === 'changed' })
  })
  app.post('/api/owner/cities', smallBody, async (req, res) => {
    const code = cityCode(requiredText(req.body, 'code', 'the city code', 3).toUpperCase())
    const name = requiredText(req.body, 'name', 'the city name', 80)
    await services.ownerSaveCity(req.user.id, code, name, boolean(req.body?.active, 'active'), true)
    res.status(201).json({ code })
  })
  app.patch('/api/owner/cities/:code', smallBody, async (req, res) => {
    const code = cityCode(req.params.code)
    const name = requiredText(req.body, 'name', 'the city name', 80)
    await services.ownerSaveCity(req.user.id, code, name, boolean(req.body?.active, 'active'), false)
    res.status(204).end()
  })
  app.post('/api/owner/categories', smallBody, async (req, res) => {
    const name = requiredText(req.body, 'name', 'the category name', 80)
    await services.ownerSaveCategory(req.user.id, null, name, boolean(req.body?.active, 'active'))
    res.status(201).json({ name })
  })
  app.patch('/api/owner/categories/:id', smallBody, async (req, res) => {
    const id = requiredText(req.params, 'id', 'the category ID', 100)
    const name = requiredText(req.body, 'name', 'the category name', 80)
    await services.ownerSaveCategory(req.user.id, id, name, boolean(req.body?.active, 'active'))
    res.status(204).end()
  })

  app.use((_req, res) => res.status(404).json({ error: 'Endpoint not found.' }))
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error)
    if (error instanceof ApiError) {
      return res.status(error.status).json({ error: error.message, ...(error.fields && { fields: error.fields }) })
    }
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large.' })
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Send a valid JSON request.' })
    if (error.status === 415) return res.status(415).json({ error: 'Unsupported request encoding.' })
    logger.error('CivicLink API request failed.', { code: typeof error.code === 'string' ? error.code : 'unexpected' })
    res.status(500).json({ error: 'The request could not be completed.' })
  })
  return app
}
