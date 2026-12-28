import React, { useEffect, useRef, useState } from 'react'
import { OwnerMonitoring, useOwnerMonitoring } from './OwnerMonitoring.jsx'
import { api } from './backendClient.js'
import { Field, Icon, PageHeading, showErrors } from './ui.jsx'

const sections = ['Overview', 'Notifications', 'City admins', 'Cities', 'Problem categories', 'Owner changes']
const emptyEntry = { id: '', code: '', name: '', active: true }
const actionNames = {
  admin_granted: 'Granted city admin access', admin_revoked: 'Removed city admin access',
  city_added: 'Added city', city_updated: 'Updated city',
  category_added: 'Added category', category_updated: 'Updated category',
}

function CatalogEditor({ kind, items, saving, mutate }) {
  const city = kind === 'city'
  const [entry, setEntry] = useState(emptyEntry)
  const [editing, setEditing] = useState(false)
  const [errors, setErrors] = useState({})
  const prefix = city ? 'owner-city-' : 'owner-category-'
  const heading = editing ? `Edit ${kind}` : `Add ${kind === 'city' ? 'a city' : 'a category'}`

  function reset() {
    setEntry(emptyEntry)
    setEditing(false)
    setErrors({})
  }

  function select(item) {
    setEntry({ ...emptyEntry, ...item })
    setEditing(true)
    setErrors({})
    document.getElementById(prefix + 'name')?.focus()
  }

  function change(event) {
    const { name, value, checked } = event.target
    setEntry(previous => ({ ...previous, [name]: name === 'active' ? checked : name === 'code' ? value.toUpperCase() : value }))
    setErrors(previous => ({ ...previous, [name]: '' }))
  }

  async function submit(event) {
    event.preventDefault()
    const name = entry.name.trim()
    const code = entry.code.trim()
    const nextErrors = {}
    if (city && !/^[A-Z]{3}$/.test(code)) nextErrors.code = 'Use a three-letter code.'
    if (!name) nextErrors.name = `Enter the ${kind} name.`
    if (Object.keys(nextErrors).length) return showErrors(nextErrors, setErrors, prefix)
    const itemId = city ? code : entry.id
    const endpoint = '/owner/' + (city ? 'cities' : 'categories')
    const path = editing ? `${endpoint}/${encodeURIComponent(itemId)}` : endpoint
    const body = { name, active: entry.active, ...(city && !editing && { code }) }
    if (await mutate(path, editing ? 'PATCH' : 'POST', body, `${kind === 'city' ? 'City' : 'Category'} saved.`, true)) reset()
  }

  return <div className="owner-grid">
    <section className="app-panel" aria-labelledby={prefix + 'heading'}>
      <h2 id={prefix + 'heading'}>{heading}</h2>
      <form className="stack-form owner-form" onSubmit={submit} noValidate>
        {city && <Field id={prefix + 'code'} name="code" label="City code" value={entry.code}
          maxLength={3} placeholder="MUX" disabled={editing || saving} onChange={change}
          hint={editing ? 'Existing reports use this code. It cannot be changed.' : 'Choose a unique three-letter code.'} error={errors.code} required />}
        <Field id={prefix + 'name'} name="name" label={city ? 'City name' : 'Category name'} value={entry.name}
          maxLength={80} onChange={change} error={errors.name} disabled={saving} required />
        <label className="owner-active"><input type="checkbox" name="active" checked={entry.active}
          disabled={saving} onChange={change} /> Accept new reports</label>
        <p className="field-hint">Inactive entries stay available on existing reports.</p>
        <div className="owner-actions">
          <button className="btn btn-primary" type="submit" disabled={saving}>{editing ? 'Save changes' : heading}</button>
          {editing && <button className="btn btn-secondary" type="button" disabled={saving} onClick={reset}>Cancel</button>}
        </div>
      </form>
    </section>
    <section className="app-panel" aria-label={city ? 'Existing cities' : 'Existing categories'}>
      <h2>{city ? 'Existing cities' : 'Existing categories'}</h2>
      <ul className="owner-list">
        {items.map(item => <li key={city ? item.code : item.id}>
          <div><strong>{item.name}</strong><p>{city && `${item.code} · `}{item.active ? 'Active' : 'Inactive'}</p></div>
          <button className="btn btn-secondary" type="button" aria-label={`Edit ${item.name}`}
            disabled={saving} onClick={() => select(item)}>Edit</button>
        </li>)}
      </ul>
    </section>
  </div>
}

function AdminAccess({ panel, saving, mutate }) {
  const [email, setEmail] = useState('')
  const [city, setCity] = useState('')
  const [errors, setErrors] = useState({})
  const [removing, setRemoving] = useState(null)
  const cityName = code => panel.cities.find(item => item.code === code)?.name ?? code

  async function grant(event) {
    event.preventDefault()
    const next = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email address.'
    if (!city) next.city = 'Select a city.'
    if (Object.keys(next).length) return showErrors(next, setErrors, 'owner-admin-')
    if (await mutate('/owner/admins', 'PUT', { email, cityCode: city, granted: true }, 'City admin access saved.')) {
      setErrors({})
      setEmail('')
      setCity('')
    }
  }

  async function revoke() {
    if (await mutate('/owner/admins', 'PUT', {
      email: removing.email, cityCode: removing.city_code, granted: false,
    }, 'City admin access removed.')) setRemoving(null)
  }

  return <div className="owner-grid">
    <section className="app-panel" aria-labelledby="grant-access">
      <h2 id="grant-access">Grant city admin access</h2>
      <form className="stack-form owner-form" onSubmit={grant} noValidate>
        <Field label="Admin email" id="owner-admin-email" type="email" value={email}
          hint="The person must already have a verified account. You do not need their password."
          onChange={event => { setEmail(event.target.value); setErrors(previous => ({ ...previous, email: '' })) }}
          maxLength={254} required disabled={saving} error={errors.email} />
        <Field as="select" label="Admin city" id="owner-admin-city" value={city}
          onChange={event => { setCity(event.target.value); setErrors(previous => ({ ...previous, city: '' })) }}
          required disabled={saving} error={errors.city}>
          <option value="">Select a city</option>
          {panel.cities.filter(item => item.active).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
        </Field>
        <button className="btn btn-primary" type="submit" disabled={saving}>Grant access</button>
      </form>
    </section>
    <section className="app-panel" aria-labelledby="assigned-admins">
      <h2 id="assigned-admins">Assigned city admins</h2>
      {panel.memberships.length === 0 && <p className="field-hint">No city admins have been assigned.</p>}
      <ul className="owner-list">
        {panel.memberships.map(item => <li key={`${item.email}-${item.city_code}`}>
          <div><strong>{item.email}</strong><p>{cityName(item.city_code)}</p></div>
          <button className="btn btn-secondary" type="button" disabled={saving}
            aria-label={`Remove ${item.email} from ${cityName(item.city_code)}`}
            onClick={() => setRemoving(item)}>Remove</button>
        </li>)}
      </ul>
      {removing && <div className="owner-removal">
        <p>Remove {removing.email} from {cityName(removing.city_code)}? Their account and complaint history will stay available.</p>
        <div className="owner-actions">
          <button className="btn btn-primary" type="button" disabled={saving} onClick={revoke}>Confirm removal</button>
          <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => setRemoving(null)}>Cancel</button>
        </div>
      </div>}
    </section>
  </div>
}

function Activity({ items }) {
  return <section className="app-panel" aria-labelledby="owner-activity">
    <h2 id="owner-activity">Recent owner activity</h2>
    {items.length === 0 ? <p className="field-hint">No changes yet.</p> : <ul className="owner-list">
      {items.map(item => <li key={item.id}><div>
        <strong>{actionNames[item.action] ?? 'Updated configuration'}</strong>
        <p>{[item.details.email || item.details.name, item.details.cityCode,
          item.details.active == null ? null : item.details.active ? 'Active' : 'Inactive'].filter(Boolean).join(' · ')}</p>
        <time className="field-hint" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>
      </div></li>)}
    </ul>}
  </section>
}

export function OwnerPanel({ token, onCatalogChange }) {
  const [section, setSection] = useState(sections[0])
  const monitor = useOwnerMonitoring(token, section)
  const [panel, setPanel] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const inFlight = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    api('/owner', { token, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setPanel(data); setError('') } })
      .catch(failure => { if (!controller.signal.aborted) { setError(failure.message); setPanel(null) } })
    return () => controller.abort()
  }, [token, revision])

  async function mutate(path, method, body, success, catalogChanged = false) {
    if (inFlight.current) return false
    inFlight.current = true
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await api(path, { token, method, body })
      if (catalogChanged) onCatalogChange()
      setNotice(result?.changed === false ? 'No access change was needed.' : success)
      try {
        setPanel(await api('/owner', { token }))
      } catch {
        setError('The change was saved. Reload the panel to see current information.')
      }
      return true
    } catch (failure) {
      setError(failure.message)
      return false
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return <div className="app-page"><div className="container owner-page">
    <PageHeading title="Owner dashboard" icon="shield">Monitor complaint activity across cities and manage city admin access.</PageHeading>
    <nav className="owner-tabs" aria-label="Owner dashboard sections">
      {sections.map(item => <button key={item} type="button" className={`btn ${section === item ? 'btn-primary' : 'btn-secondary'}`}
        aria-pressed={section === item} disabled={saving} onClick={() => { setSection(item); setNotice('') }}>
        {item}
        {item === 'Notifications' && monitor.unreadCount > 0 &&
          <span className="monitor-badge" aria-label={monitor.unreadCount + ' unread'}>{monitor.unreadCount}</span>}
      </button>)}
    </nav>
    {notice && <p className="save-feedback owner-feedback" role="status">{notice}</p>}
    {error && <p className="action-error owner-feedback" role="alert">{error}{' '}
      <button className="text-link" type="button" disabled={saving} onClick={() => { setError(''); setRevision(value => value + 1) }}>Reload panel</button>
    </p>}
    {!panel && !error && <p role="status" className="field-hint">Loading owner panel…</p>}
    {panel && section === 'City admins' && <AdminAccess panel={panel} saving={saving} mutate={mutate} />}
    {panel && section === 'Cities' && <CatalogEditor key="cities" kind="city" items={panel.cities} saving={saving} mutate={mutate} />}
    {panel && section === 'Problem categories' && <CatalogEditor key="categories" kind="category" items={panel.categories} saving={saving} mutate={mutate} />}
    {panel && section === 'Owner changes' && <Activity items={panel.audit} />}
    {['Overview', 'Notifications'].includes(section) && <OwnerMonitoring monitor={monitor}
      inbox={section === 'Notifications'} onOpenInbox={() => setSection('Notifications')} />}
  </div></div>
}
