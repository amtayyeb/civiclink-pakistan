import { createApp } from '../src/app.js'
import { ownerDatabase } from './owner-db.js'

const { services } = await ownerDatabase()
const server = createApp({ services }).listen(3002, '127.0.0.1', () => {
  console.log('Owner test API is using an in-memory local database on http://127.0.0.1:3002')
})
server.on('error', error => {
  console.error(error.message)
  process.exitCode = 1
})
