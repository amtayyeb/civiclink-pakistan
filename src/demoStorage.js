import { demoAccount, demoAdmins } from './data.js'

const prefix = 'civiclink.part2.'

export function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(prefix + key)) ?? fallback
  } catch {
    return fallback
  }
}

export function writeLocal(key, value) {
  localStorage.setItem(prefix + key, JSON.stringify(value))
}

export function watchLocal(key, fallback, onChange) {
  function handleStorage(event) {
    if (event.storageArea === localStorage && (event.key === prefix + key || event.key === null)) {
      onChange(readLocal(key, fallback))
    }
  }
  window.addEventListener('storage', handleStorage)
  return () => window.removeEventListener('storage', handleStorage)
}

export async function passwordVerifier(password, salt) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: encoder.encode(salt),
    iterations: 600_000,
    hash: 'SHA-256',
  }, key, 256)
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function authenticate({ name, email, password }, creating, adminOnly = false) {
  const accounts = readLocal('accounts', [])
  const existing = accounts.find(account => account.email === email)
  const demoAdmin = demoAdmins.find(admin => admin.email === email)
  if (creating) {
    if (existing || demoAdmin || email === demoAccount.email) return { error: 'An account with this email already exists. Log in instead.', field: 'email' }
    const salt = crypto.randomUUID()
    const verifier = await passwordVerifier(password, salt)
    writeLocal('accounts', [...accounts, { name, email, salt, verifier }])
    return { user: { name, email } }
  }

  if (demoAdmin && password === demoAdmin.password) {
    return { user: { name: demoAdmin.name, email, role: 'admin' } }
  }
  if (adminOnly) return { error: 'The email or password does not match a demo admin account.' }
  if (email === demoAccount.email && password === demoAccount.password) {
    return { user: { name: demoAccount.name, email } }
  }
  if (existing && await passwordVerifier(password, existing.salt) === existing.verifier) {
    return { user: { name: existing.name, email } }
  }
  return { error: 'The email or password does not match a demo account.' }
}

export async function preparePhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG or WebP photo.')
  }
  if (file.size > 8 * 1024 * 1024) throw new Error('Choose a photo smaller than 8 MB.')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This photo could not be opened. Choose another photo.')
  })
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.73)
  } finally {
    bitmap.close()
  }
}
