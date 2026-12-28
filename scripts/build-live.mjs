import { build, loadEnv } from 'vite'

const mode = 'live'
const sameOrigin = process.argv.includes('--same-origin')
if (sameOrigin) process.env.VITE_API_ORIGIN = ''
const env = loadEnv(mode, process.cwd(), 'VITE_')
const httpsVariables = sameOrigin ? ['VITE_SUPABASE_URL'] : ['VITE_API_ORIGIN', 'VITE_SUPABASE_URL']
for (const name of httpsVariables) {
  let origin
  try { origin = new URL(env[name]) } catch { throw new Error(`Set ${name} to its hosted HTTPS origin.`) }
  if (origin.protocol !== 'https:' || origin.origin !== env[name] ||
      ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)) {
    throw new Error(`Set ${name} to its hosted HTTPS origin without a path or trailing slash.`)
  }
}
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '')) {
  throw new Error('Set VITE_SUPABASE_PUBLISHABLE_KEY to the project’s browser-safe publishable key.')
}
await build({ mode })
