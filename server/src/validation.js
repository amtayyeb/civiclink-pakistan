import sharp from 'sharp'

export const statuses = ['Reported', 'In Progress', 'Resolved']
export const departments = ['Road Maintenance', 'Waste Management', 'Street Lighting', 'Water Services', 'Public Works']

export class ApiError extends Error {
  constructor(status, message, fields) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

export function requiredText(body, key, label, max) {
  const value = typeof body?.[key] === 'string' ? body[key].trim() : ''
  if (!value || value.length > max) {
    const message = !value ? `Enter ${label}.` : `${label} must be at most ${max} characters.`
    throw new ApiError(400, 'Check the required fields.', { [key]: message })
  }
  return value
}

export function choice(value, key, options) {
  if (!options.includes(value)) {
    throw new ApiError(400, 'Check the selected options.', { [key]: `Choose a valid ${key}.` })
  }
  return value
}

export function mapCoordinates(value) {
  if (value == null) return { latitude: null, longitude: null }
  const { latitude, longitude } = value
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 85.051128 || Math.abs(longitude) > 180) {
    throw new ApiError(400, 'Select a valid location on the map.', { pin: 'Select a valid location on the map.' })
  }
  return { latitude, longitude }
}

export function trackingId(value) {
  const id = value.trim().toUpperCase()
  if (!/^PK-[A-Z]{3}-[0-9]{4}-[A-F0-9]{30}$/.test(id)) {
    throw new ApiError(404, 'Complaint not found.')
  }
  return id
}

export function pagination(query) {
  const limit = Number(query.limit ?? 25)
  const offset = Number(query.offset ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 ||
      !Number.isInteger(offset) || offset < 0 || offset > 10000 ||
      Array.isArray(query.limit) || Array.isArray(query.offset)) {
    throw new ApiError(400, 'Use a limit of 1–100 and an offset of 0–10000.')
  }
  return { limit, offset }
}

export async function normalizedPhoto(value) {
  const invalid = new ApiError(400, 'Check the problem photo.', {
    photo: 'Choose a readable JPG, PNG or WebP photo up to 4 MB.',
  })
  const maxBytes = 4 * 1024 * 1024
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes / 3) * 4 + 40) throw invalid
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length % 4 !== 0) throw invalid
  const bytes = Buffer.from(match[2], 'base64')
  if (!bytes.length || bytes.length > maxBytes || bytes.toString('base64') !== match[2]) throw invalid
  try {
    const image = sharp(bytes, { limitInputPixels: 24_000_000, failOn: 'error' })
    const { format } = await image.metadata()
    if (format !== match[1]) throw invalid
    return await image.rotate().resize(1440, 1440, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).jpeg({ quality: 80 }).toBuffer()
  } catch {
    throw invalid
  }
}
