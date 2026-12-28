import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'
import './part-two.css'
import './part-three.css'
import './owner.css'

const RootApp = import.meta.env.DEV && import.meta.env.MODE === 'owner-test'
  ? React.lazy(() => import('../test-support/OwnerPreview.jsx'))
  : import.meta.env.MODE === 'live' || (import.meta.env.DEV && import.meta.env.MODE === 'backend')
  ? React.lazy(() => import('./BackendApp.jsx'))
  : App

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <React.Suspense fallback={<p role="status">Loading CivicLink…</p>}><RootApp /></React.Suspense>
  </React.StrictMode>,
)
