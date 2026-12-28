import app from '../server/src/index.js'

export default function handler(req, res) {
  const url = new URL(req.url, 'https://civiclink.invalid')
  if (url.pathname === '/api/civiclink') {
    const path = url.searchParams.get('__civic_route')
    if (!path || path.startsWith('/') || /(?:^|\/)\.{1,2}(?:\/|$)/.test(path)) {
      res.statusCode = 404
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify({ error: 'Endpoint not found.' }))
    }
    url.pathname = '/api/' + path
    url.searchParams.delete('__civic_route')
    req.url = url.pathname + url.search
  }

  return app(req, res)
}
