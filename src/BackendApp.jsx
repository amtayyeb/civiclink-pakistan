import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AccountPage, ComplaintDetails, MyComplaints, ReportPage } from './PartTwo.jsx'
import { AdminDashboard } from './AdminDashboard.jsx'
import { AdminCityMap } from './AdminCityMap.jsx'
import { OwnerPanel } from './OwnerPanel.jsx'
import { CityMap } from './CityMap.jsx'
import { ConfirmEmail, rememberSignupRequest } from './ConfirmEmail.jsx'
import { Benefits, Callout, Categories, Footer, Header, Hero, HowItWorks, useCivicRoute } from './App.jsx'
import { Icon, PageHeading, StatusBadge } from './ui.jsx'
import { api, guestReports, rememberGuestReport, reportBody, reportModel, supabaseAuth } from './backendClient.js'

function useRequest(load, interval) {
  const [state, setState] = useState({ data: null, error: null, source: null })
  const [revision, refresh] = useState(0)
  useEffect(() => {
    if (!load) return
    const controller = new AbortController()
    let running = false
    async function run() {
      if (running) return
      running = true
      try {
        const data = await load(controller.signal)
        if (!controller.signal.aborted) setState({ data, error: null, source: load })
      } catch (error) {
        if (!controller.signal.aborted) setState({ data: null, error, source: load })
      } finally {
        running = false
      }
    }
    run()
    const timer = interval ? setInterval(run, interval) : undefined
    return () => { controller.abort(); clearInterval(timer) }
  }, [load, interval, revision])
  return {
    ...(state.source === load ? state : { data: null, error: null }),
    retry: () => refresh(value => value + 1),
    replace: data => setState({ data, error: null, source: load }),
  }
}

function PageState({ title, error, retry }) {
  return <div className="app-page"><div className="container app-medium">
    <PageHeading title={title} />
    <p className={error ? 'action-error' : 'field-hint'} role={error ? 'alert' : 'status'}>{error?.message ?? 'Loading…'}</p>
    {error && retry && <p><button className="btn btn-secondary" type="button" onClick={retry}>Retry</button></p>}
  </div></div>
}

const live = import.meta.env.MODE === 'live'
const loadCatalog = signal => api('/catalog', { signal })
const loadCounts = signal => api('/city-map', { signal })
const complaintPath = id => `/reports/${encodeURIComponent(id)}`

function BackendTracking({ catalog }) {
  const [text, setText] = useState('')
  const [searched, setSearched] = useState('')
  const [invalid, setInvalid] = useState('')
  const input = useRef(null)
  const load = useCallback(signal => api(complaintPath(searched), { signal }), [searched])
  const query = useRequest(searched ? load : null, 8000)
  const result = query.data && reportModel(query.data.report, catalog, query.data.updates)
  const message = invalid || query.error?.message

  function search(event) {
    event.preventDefault()
    const id = text.trim().toUpperCase()
    if (!id) {
      setInvalid('Please enter your complaint ID.')
      input.current?.focus()
      return
    }
    setInvalid('')
    setText(id)
    if (id === searched) query.retry()
    setSearched(id)
  }

  return <section id="track" className="section track-section"><div className="container track-grid">
    <div className="track-copy"><h2>Track a complaint</h2><p>Enter the ID from your submission receipt. You can see the status and public updates without signing in.</p></div>
    <div className="track-panel">
      <form onSubmit={search} noValidate>
        <label htmlFor="backend-tracking-id">Complaint ID</label>
        <div className={`track-input-wrap ${message ? 'input-error' : ''}`}>
          <Icon name="search" size={19} />
          <input id="backend-tracking-id" ref={input} value={text} onChange={event => {
            setText(event.target.value); setInvalid(''); setSearched('')
          }} aria-invalid={Boolean(message)} aria-describedby={message ? 'backend-track-error' : undefined} />
        </div>
        {message && <p className="form-error" id="backend-track-error" role="alert">{message}</p>}
        <button type="submit" className="btn btn-primary track-submit">Check status <Icon name="arrow" size={18} /></button>
      </form>
      {searched && !message && !result && <p className="field-hint" role="status">Looking up the complaint…</p>}
      {result && <div className="tracking-result" aria-live="polite">
        <div className="result-header"><strong>{result.id}</strong><StatusBadge status={result.status} /></div>
        <h4>{result.title}</h4><p><Icon name="pin" size={15} /> {result.city}</p>
        <div className="result-update"><small>Latest update · {result.updated}</small><span>{result.progress}</span></div>
        <a className="text-link tracking-details" href={`#complaint/${result.id}`}>View complaint details</a>
      </div>}
    </div>
  </div></section>
}

function BackendDetails({ id, token, catalog, justSubmitted }) {
  const load = useCallback(async signal => {
    const publicData = await api(complaintPath(id), { signal })
    const own = token ? await api('/me' + complaintPath(id), { token, signal }).catch(error => {
      if (error.status === 404) return null
      throw error
    }) : null
    return { private: Boolean(own), report: reportModel({
      ...own?.report, ...publicData.report,
    }, catalog, publicData.updates) }
  }, [id, token, catalog])
  const details = useRequest(load)
  if (details.error?.status === 404) return <ComplaintDetails />
  if (!details.data) return <PageState title="Complaint details" error={details.error} retry={details.retry} />
  return <ComplaintDetails complaint={details.data.report} isOwner={details.data.private || guestReports().some(report => report.tracking_id === id)}
    showPrivate={details.data.private} justSubmitted={justSubmitted} />
}

function BackendMyComplaints({ catalog, token, user }) {
  const load = useCallback(async signal => {
    if (token) return (await api('/me/reports?limit=100', { token, signal })).reports
    return Promise.all(guestReports().slice(0, 30).map(async report => {
      try {
        return (await api(complaintPath(report.tracking_id), { signal })).report
      } catch (error) {
        if (error.status === 404) return null
        throw error
      }
    })).then(rows => rows.filter(Boolean))
  }, [token])
  const query = useRequest(load)
  if (!query.data) return <PageState title="My complaints" error={query.error} retry={query.retry} />
  return <MyComplaints user={user} complaints={query.data.map(row => reportModel(row, catalog))} connected />
}

function BackendCityMap({ adminAccess }) {
  const map = useRequest(loadCounts)
  if (!map.data) return <PageState title="City map" error={map.error} retry={map.retry} />
  return <CityMap cityCounts={map.data.cities} adminAccess={adminAccess} />
}

function BackendAdmin({ admin, section, parameter, token, catalog }) {
  const [updateError, setUpdateError] = useState('')
  const loadStaff = useCallback(async (city, department, signal) => {
    const query = new URLSearchParams({ city, department })
    return (await api(`/admin/staff?${query}`, { token, signal })).staff
  }, [token])

  const loadPage = useCallback(async (filters, offset, signal) => {
    const query = new URLSearchParams({ limit: '26', offset: String(offset) })
    if (filters.city) query.set('city', catalog.allCities.find(city => city.name === filters.city).code)
    if (filters.category) query.set('category', filters.category)
    if (filters.status) query.set('status', filters.status)
    if (filters.query.trim()) query.set('search', filters.query.trim())
    const { reports } = await api(`/admin/reports?${query}`, { token, signal })
    return { rows: reports.slice(0, 25).map(row => reportModel(row, catalog)), more: reports.length > 25 }
  }, [token, catalog])

  const load = useCallback(async signal => {
    if (section === 'overview') {
      const [recent, totals] = await Promise.all([
        api('/admin/reports?limit=5', { token, signal }),
        loadCounts(signal),
      ])
      const counts = Object.fromEntries(catalog.statuses.map(status => [status,
        totals.cities.filter(item => admin.cities.includes(item.name))
          .reduce((sum, item) => sum + (item.counts[status] ?? 0), 0),
      ]))
      return { complaints: recent.reports.map(row => reportModel(row, catalog)), counts }
    }
    const [details, history] = await Promise.all([
      api('/admin' + complaintPath(parameter), { token, signal }),
      api(complaintPath(parameter), { signal }),
    ])
    const report = details.report
    if (report.staff_id) {
      const people = await loadStaff(report.city_code, report.department, signal)
      report.staffName = people.find(person => person.id === report.staff_id)?.name
    }
    return { complaints: [reportModel(report, catalog, history.updates)] }
  }, [admin, catalog, token, section, parameter, loadStaff])

  const content = useRequest(section === 'complaints' ? null : load)

  async function save(id, changes) {
    const update = Object.hasOwn(changes, 'note')
    await api(`/admin${complaintPath(id)}/${update ? 'updates' : 'assignment'}`, {
      method: update ? 'POST' : 'PATCH',
      token,
      body: update ? changes : { department: changes.department, staffId: changes.staff || null },
    })
    setUpdateError('')
    try {
      content.replace(await load())
    } catch {
      setUpdateError('The change was saved. Reload the complaint to see its current details.')
    }
  }

  if (section === 'report' && content.error?.status === 404) {
    return <AdminDashboard connected admin={admin} complaints={[]} section={section} parameter={parameter} />
  }
  if (section !== 'complaints' && !content.data) {
    return <PageState title="Admin dashboard" error={content.error} retry={content.retry} />
  }
  return <>
    {updateError && <p className="container action-error" role="alert">{updateError}{' '}
      <button className="text-link" type="button" onClick={() => { setUpdateError(''); content.retry() }}>Reload complaint</button>
    </p>}
    <AdminDashboard connected admin={admin} complaints={content.data?.complaints ?? []}
      counts={content.data?.counts} section={section} parameter={parameter}
      onSave={save} loadStaff={loadStaff} loadPage={loadPage} categoryOptions={catalog.allCategories} />
  </>
}

export default function BackendApp({ auth = supabaseAuth, developmentNotice = 'Development mode. Reports are saved in Supabase. Use sample data and photos.' } = {}) {
  const { route, page, parameter, detail, isHome } = useCivicRoute()
  const [session, setSession] = useState(undefined)
  const [logoutError, setLogoutError] = useState('')
  const [submittedId, setSubmittedId] = useState('')
  const token = session?.access_token
  const catalog = useRequest(loadCatalog)
  const loadProfile = useCallback(signal => api('/me', { token, signal }), [token])
  const profile = useRequest(token ? loadProfile : null)
  const user = session?.user && { name: session.user.user_metadata?.name || session.user.email || 'Citizen' }
  const cityNames = profile.data?.adminCities.map(code => catalog.data?.allCities.find(city => city.code === code)?.name ?? code)
  const admin = cityNames?.length ? { name: user.name, cities: cityNames } : null
  const isOwner = Boolean(profile.data?.isOwner)

  useEffect(() => {
    if (!auth) { setSession(null); return }
    const { data: { subscription } } = auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })
    return () => subscription.unsubscribe()
  }, [auth])

  function onReport() { window.location.hash = 'report' }

  async function signIn(values, creating, adminOnly) {
    if (!auth) return { error: 'Set the browser’s Supabase URL and publishable key to use accounts.' }
    const { email, password } = values
    const signupRequest = creating ? window.crypto?.randomUUID?.() : undefined
    const { data, error } = creating
      ? await auth.signUp({ email, password, options: { data: { name: values.name, signup_request: signupRequest } } })
      : await auth.signInWithPassword({ email, password })
    if (error) return { error: error.message }
    if (!data.session) {
      rememberSignupRequest(signupRequest)
      return { notice: 'Check your email and open the confirmation link to activate your account.' }
    }
    const access = await api('/me', { token: data.session.access_token })
    if (adminOnly && !access.adminCities.length) {
      await auth.signOut({ scope: 'local' })
      return { error: 'This account has no city admin assignment.' }
    }
    return { user: { isAdmin: access.adminCities.length > 0, isOwner: access.isOwner } }
  }

  async function signOut() {
    setLogoutError('')
    try {
      const { error } = await auth.signOut({ scope: 'local' })
      if (error) throw error
      window.location.hash = 'top'
    } catch {
      setLogoutError('Could not log out. Try again.')
    }
  }

  async function submit(fields) {
    const { report } = await api('/reports', {
      method: 'POST', token,
      body: { ...reportBody(fields, catalog.data), description: fields.description, reviewed: true, ...(fields.pin && { pin: fields.pin }) },
    })
    if (!token) rememberGuestReport(report)
    setSubmittedId(report.tracking_id)
    window.location.hash = `complaint/${report.tracking_id}`
  }

  const aiAvailable = Boolean(catalog.data?.aiDrafts)
  const draft = aiAvailable ? async fields => (await api('/reports/draft', {
    method: 'POST', body: reportBody(fields, catalog.data),
  })).description : undefined

  let content
  if (page === 'confirm-email') content = <ConfirmEmail key={route} auth={auth} route={route} session={session} />
  else if (!catalog.data) content = <PageState title="CivicLink Pakistan" error={catalog.error} retry={catalog.retry} />
  else if (isHome) content = <>
    <Hero onReport={onReport} live={live} /><Benefits aiAvailable={aiAvailable} /><HowItWorks aiAvailable={aiAvailable} />
    <div id="categories"><Categories catalogCategories={catalog.data.categories} /></div><BackendTracking catalog={catalog.data} /><Callout onReport={onReport} />
  </>
  else if (['login', 'signup', 'admin-login'].includes(page)) content = <AccountPage key={page}
    creating={page === 'signup'} adminOnly={page === 'admin-login'} accountAuth={signIn}
    onLogin={account => { window.location.hash = page !== 'admin-login' && account.isOwner ? 'owner' : account.isAdmin ? 'admin' : 'my-complaints' }} />
  else if (session === undefined && ['report', 'my-complaints', 'admin', 'complaint', 'owner'].includes(page)) {
    content = <PageState title="CivicLink Pakistan" />
  }
  else if (page === 'report') content = <ReportPage key={route} user={user} catalog={catalog.data}
    onSubmit={submit} onDraft={draft}
    searchPlaces={(query, signal) => api('/locations/search', { method: 'POST', body: { query }, signal })}
    lookupAddress={(pin, signal) => api('/locations/reverse', { method: 'POST', body: pin, signal })}
    initialCategory={catalog.data.categories.find(item => encodeURIComponent(item.id) === parameter)?.id ?? ''} />
  else if (page === 'my-complaints') content = <BackendMyComplaints catalog={catalog.data} token={token} user={user} />
  else if (page === 'city-map') content = <BackendCityMap adminAccess={Boolean(admin)} />
  else if (page === 'owner') {
    if (token && !profile.data) content = <PageState title="Owner panel" error={profile.error} retry={profile.retry} />
    else if (isOwner) content = <OwnerPanel token={token} onCatalogChange={catalog.retry} />
    else content = <div className="app-page"><div className="container app-medium">
      <PageHeading title="Owner panel" icon="shield">{token ? 'This account does not have owner access.' : 'Log in with the owner account.'}</PageHeading>
      <a className="btn btn-primary" href="#login">Log in</a>
    </div></div>
  }
  else if (page === 'admin') {
    if (token && !profile.data) content = <PageState title="Admin dashboard" error={profile.error} retry={profile.retry} />
    else if (!admin) content = <AdminDashboard connected signedIn={Boolean(token)} />
    else if (parameter === 'map') content = <AdminCityMap admin={admin} token={token}
      cities={catalog.data.allCities.filter(city => profile.data.adminCities.includes(city.code))}
      categories={catalog.data.allCategories} />
    else content = <BackendAdmin key={route} admin={admin} token={token} catalog={catalog.data}
      section={['complaints', 'report'].includes(parameter) ? parameter : 'overview'} parameter={detail} />
  }
  else if (page === 'complaint' && parameter) content = <BackendDetails key={route} id={parameter}
    catalog={catalog.data} token={token} justSubmitted={submittedId === parameter} />
  else content = <ComplaintDetails />

  return <>
    <div id="top" />
    <Header key={route} route={page} onReport={onReport} user={user} onLogout={signOut} isOwner={isOwner} />
    <div className="demo-notice"><div className="container">{live
      ? 'Report public infrastructure issues. Avoid including personal details in descriptions or photos.'
      : developmentNotice}</div></div>
    {logoutError && <p className="container action-error" role="alert">{logoutError}</p>}
    <main>{content}</main>
    <Footer onReport={onReport} />
  </>
}
