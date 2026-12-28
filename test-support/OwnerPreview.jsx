import React from 'react'
import BackendApp from '../src/BackendApp.jsx'

const accounts = [
  { email: 'owner@civiclink.test', name: 'Local Owner', token: 'local-owner-token' },
  { email: 'admin@civiclink.test', name: 'Local City Admin', token: 'local-city-token' },
]
const listeners = new Set()
let current = null
function emit(event) { listeners.forEach(listener => listener(event, current)) }

const fixtureAuth = {
  onAuthStateChange(listener) {
    listeners.add(listener)
    listener('INITIAL_SESSION', current)
    return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } }
  },
  async signInWithPassword({ email, password }) {
    const account = accounts.find(item => item.email === email)
    if (!account || password !== 'LocalOwner2026') return { error: { message: 'Use a local test account.' } }
    current = { access_token: account.token, user: { email, user_metadata: { name: account.name } } }
    emit('SIGNED_IN')
    return { data: { session: current } }
  },
  async signUp() { return { error: { message: 'This preview has fixed local test accounts.' } } },
  async signOut() { current = null; emit('SIGNED_OUT'); return { error: null } },
}

export default function OwnerPreview() {
  return <BackendApp auth={fixtureAuth} developmentNotice="Local test preview. Reports and changes reset when the test API restarts." />
}
