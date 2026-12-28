import { createApp } from './app.js'
import { supabaseServices } from './supabase.js'
import { ApiError } from './validation.js'

const { SUPABASE_URL, SUPABASE_SERVER_KEY, N8N_WEBHOOK_URL, N8N_WEBHOOK_SECRET, N8N_DRAFTS_ENABLED } = process.env
if (!SUPABASE_URL || !SUPABASE_SERVER_KEY || SUPABASE_URL === 'https://your-project.supabase.co' ||
    SUPABASE_SERVER_KEY === 'replace-with-your-dev-server-key') {
  console.error('Configure SUPABASE_URL and SUPABASE_SERVER_KEY in server/.env before starting the API.')
  process.exit(1)
}
if (Boolean(N8N_WEBHOOK_URL) !== Boolean(N8N_WEBHOOK_SECRET)) {
  console.error('Configure both n8n settings or leave both blank for manual complaint descriptions.')
  process.exit(1)
}

async function requestDraft(issue, photo) {
  try {
    const response = await fetch(N8N_WEBHOOK_URL, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${N8N_WEBHOOK_SECRET}` },
      body: JSON.stringify({ ...issue, photo: `data:image/jpeg;base64,${photo.toString('base64')}` }),
    })
    if (!response.ok) throw new Error('Webhook rejected the draft request.')
    const data = await response.json()
    const description = typeof data?.description === 'string' ? data.description.trim() : ''
    if (!description || description.length > 1500) throw new Error('Invalid draft response.')
    return description
  } catch {
    throw new ApiError(502, 'AI drafting did not return a usable description. Try again or write it manually.')
  }
}

const frontendOrigin = process.env.FRONTEND_ORIGIN || undefined
if (frontendOrigin && (new URL(frontendOrigin).origin !== frontendOrigin || !frontendOrigin.startsWith('https://'))) {
  throw new Error('FRONTEND_ORIGIN must be the exact HTTPS address of the frontend, with no path.')
}
const sameOrigin = Boolean(process.env.VERCEL && !frontendOrigin)
if (process.env.NODE_ENV === 'production' && !frontendOrigin && !sameOrigin) {
  throw new Error('Configure FRONTEND_ORIGIN for the hosted API.')
}
const trustProxy = Number(process.env.TRUST_PROXY_HOPS || (process.env.VERCEL ? '1' : '0'))
if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 10) {
  throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 10.')
}
const app = createApp({
  services: supabaseServices(SUPABASE_URL, SUPABASE_SERVER_KEY),
  generateDraft: N8N_WEBHOOK_URL && N8N_DRAFTS_ENABLED !== 'false' ? requestDraft : undefined,
  frontendOrigin,
  sameOrigin,
  trustProxy,
})
if (!process.env.VERCEL) {
  const host = process.env.HOST || '127.0.0.1'
  const port = Number(process.env.PORT || 3001)
  app.listen(port, host, () => console.log(`CivicLink API ready at http://${host}:${port}`))
}
export default app
