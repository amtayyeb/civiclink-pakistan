import React, { useEffect, useRef, useState } from 'react'
import { adminFor, categories, cities, cityStaff, complaintTimeline, demoAccount, demoComplaints, departments, formatDate, sampleComplaints, statuses } from './data.js'
import { readLocal, watchLocal, writeLocal } from './demoStorage.js'
import { AccountPage, ComplaintDetails, MyComplaints, ReportPage } from './PartTwo.jsx'
import { Icon, StatusBadge } from './ui.jsx'
import { AdminDashboard } from './AdminDashboard.jsx'
import { CityMap } from './CityMap.jsx'

function Brand() {
  return <a className="brand" href="#top" aria-label="CivicLink Pakistan home">
    <span className="brand-mark"><span /><span /><span /><span /></span>
    <span className="brand-name">civic<span>link</span><small>PAKISTAN</small></span>
  </a>
}

export function Header({ onReport, user, onLogout, route, isOwner = false }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return <header className="site-header">
    <div className="container header-inner">
      <Brand />
      <nav className={open ? 'main-nav open' : 'main-nav'} aria-label="Main navigation">
        <a href="#top" onClick={close}>Home</a>
        <a href="#how-it-works" onClick={close}>How it works</a>
        <a href="#track" onClick={close}>Track a complaint</a>
        <a href="#city-map" aria-current={route === 'city-map' ? 'page' : undefined} onClick={close}>City map</a>
        <a href="#my-complaints" aria-current={route === 'my-complaints' ? 'page' : undefined} onClick={close}>My complaints</a>
        <a href="#admin" aria-current={route === 'admin' ? 'page' : undefined} onClick={close}>Admin</a>
        {isOwner && <a href="#owner" aria-current={route === 'owner' ? 'page' : undefined} onClick={close}>Owner</a>}
        {user ? <button className="nav-account" type="button" onClick={() => { close(); onLogout() }}>Log out</button>
          : <a href="#login" aria-current={route === 'login' ? 'page' : undefined} onClick={close}>Log in</a>}
        <button className="nav-mobile-report" onClick={() => { close(); onReport() }}>Report a problem <Icon name="arrow" size={17} /></button>
      </nav>
      <button className="btn btn-primary nav-report" onClick={onReport}>Report a problem <Icon name="arrowUp" size={17} /></button>
      <button className="menu-toggle" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} size={24} /></button>
    </div>
  </header>
}

export function Hero({ onReport, live = false }) {
  return <section className="hero" aria-labelledby="hero-title">
    <div className="container hero-grid">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-dot" /> BETTER CITIES, TOGETHER</div>
        <h1 id="hero-title">A better city starts with <em>your voice.</em></h1>
        <p>Spot a problem in your city? Report it in minutes, follow its progress, and help build the Pakistan we all deserve.</p>
        <div className="hero-actions">
          <button className="btn btn-primary btn-large" onClick={onReport}>Report a problem <Icon name="arrow" size={19} /></button>
          <a className="btn btn-secondary btn-large" href="#track">Track a complaint</a>
        </div>
        <div className="hero-proof"><span className="proof-icon"><Icon name="shield" size={17} /></span> Free to use <span className="proof-divider" /> No account needed <span className="proof-divider" /> Available across Pakistan</div>
      </div>
      <div className="hero-art" aria-label="Illustration of city issue reporting">
        <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
        <div className="art-skyline">
          <div className="building building-one"><i /><i /><i /><i /><i /><i /></div>
          <div className="building building-two"><i /><i /><i /><i /><i /><i /><i /><i /></div>
          <div className="building building-three"><i /><i /><i /><i /></div>
          <div className="building building-four"><i /><i /><i /><i /><i /><i /></div>
          <div className="art-road" />
        </div>
        <div className="art-pin pin-one"><Icon name="pin" size={19} /></div>
        <div className="art-pin pin-two"><Icon name="pin" size={19} /></div>
        {live ? <div className="report-preview" aria-hidden="true">
          <div className="preview-top"><span className="preview-icon"><Icon name="clipboard" size={18} /></span><span className="preview-caption">CIVICLINK <strong>Report an issue</strong></span></div>
          <div className="preview-rule" />
          <div className="preview-bottom"><Icon name="pin" size={15} /> Track progress with your complaint ID</div>
        </div> : <>
          <div className="report-preview">
            <div className="preview-top"><span className="preview-icon"><Icon name="road" size={18} /></span><span className="preview-caption">NEW REPORT <strong>Road damage</strong></span><span className="preview-check"><Icon name="check" size={15} strokeWidth={3} /></span></div>
            <div className="preview-rule" />
            <div className="preview-bottom"><Icon name="pin" size={15} /> Lahore, Punjab <StatusBadge status="Reported" /></div>
          </div>
          <div className="art-bubble"><Icon name="check" size={15} strokeWidth={3} /> Report submitted!</div>
        </>}
      </div>
    </div>
  </section>
}

export function Benefits({ aiAvailable = true }) {
  return <section className="benefit-band"><div className="container benefit-grid">
    <div><span className="benefit-icon"><Icon name="camera" /></span><span><strong>Report in minutes</strong><small>Photo, location, and done</small></span></div>
    <div><span className="benefit-icon"><Icon name={aiAvailable ? 'spark' : 'pin'} /></span><span>{aiAvailable
      ? <><strong>AI helps you write</strong><small>Clear descriptions, less effort</small></>
      : <><strong>Send it to the right city</strong><small>Choose a city and describe the issue</small></>}</span></div>
    <div><span className="benefit-icon"><Icon name="clipboard" /></span><span><strong>Stay in the loop</strong><small>Track every update by ID</small></span></div>
  </div></section>
}

export function HowItWorks({ aiAvailable = true }) {
  const steps = [
    { icon: 'pin', number: '01', title: 'Tell us where', description: 'Choose your city and add the exact location of the problem.' },
    { icon: 'camera', number: '02', title: 'Show the issue', description: aiAvailable
      ? 'Upload a photo. AI helps draft a complaint you can review and edit.'
      : 'Upload a photo, describe the issue, and review the details before submitting.' },
    { icon: 'clipboard', number: '03', title: 'Track progress', description: 'Submit your report and use your unique ID to follow updates.' },
  ]
  return <section id="how-it-works" className="section how-section"><div className="container">
    <div className="section-heading centered"><span className="section-kicker">SIMPLE BY DESIGN</span><h2>How it works</h2><p>Three easy steps to make your city a better place.</p></div>
    <div className="steps-grid">{steps.map(step => <div className="step-card" key={step.number}><div className="step-top"><span className="step-icon"><Icon name={step.icon} size={25} /></span><span className="step-number">{step.number}</span></div><h3>{step.title}</h3><p>{step.description}</p></div>)}</div>
  </div></section>
}

export function Categories({ catalogCategories }) {
  const items = catalogCategories ? catalogCategories.map(category => {
    const known = categories.find(item => item.title === category.id)
    return { icon: known?.icon || 'clipboard', detail: known?.detail, title: category.name, id: category.id }
  }) : categories.filter(item => item.detail).map(item => ({ ...item, id: item.title }))
  return <section className="section categories-section"><div className="container"><div className="section-heading"><span className="section-kicker">WHAT CAN YOU REPORT?</span><h2>Your city, your concerns.</h2><p>From everyday issues to urgent repairs, your report helps the right team take action.</p></div><div className="category-grid">{items.map(item => (
    <a className="category-card" key={item.id} href={`#report/${encodeURIComponent(item.id)}`}>
      <span className="category-icon"><Icon name={item.icon} size={25} /></span>
      <div><h3>{item.title}</h3><p>{item.detail}</p></div>
      <Icon name="arrowUp" size={17} className="category-arrow" />
    </a>
  ))}</div></div></section>
}

function TrackSection({ complaints }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [resultId, setResultId] = useState('')
  const result = complaints.find(item => item.id === resultId)
  const inputRef = useRef(null)

  function search(event) {
    event.preventDefault()
    const id = value.trim().toUpperCase()
    setResultId('')
    if (!id) {
      setError('Please enter your complaint ID.')
      inputRef.current?.focus()
      return
    }
    const complaint = complaints.find(item => item.id === id)
    if (!complaint) {
      setError('We could not find that ID. Check it and try a demo ID below.')
      return
    }
    setError('')
    setValue(id)
    setResultId(complaint.id)
  }

  return <section id="track" className="section track-section"><div className="container track-grid">
    <div className="track-copy"><span className="section-kicker">KNOW WHAT'S HAPPENING</span><h2>Every report deserves a follow-up.</h2><p>Enter your complaint ID to see its current status and the latest public update. No sign-in needed.</p><div className="track-feature"><span><Icon name="check" size={17} /></span> Real-time status updates</div><div className="track-feature"><span><Icon name="check" size={17} /></span> Clear progress, from report to resolution</div></div>
    <div className="track-panel">
      <div className="track-panel-head"><span className="track-panel-icon"><Icon name="search" size={23} /></span><div><h3>Track your complaint</h3><p>See where things stand</p></div></div>
      <form onSubmit={search} noValidate>
        <label htmlFor="complaint-id">Complaint ID</label>
        <div className={`track-input-wrap ${error ? 'input-error' : ''}`}>
          <Icon name="search" size={19} />
          <input id="complaint-id" ref={inputRef} value={value} placeholder="e.g. PK-KHI-2025-1042"
            onChange={event => { setValue(event.target.value); setError(''); setResultId('') }}
            aria-invalid={Boolean(error)} aria-describedby={error ? 'tracking-error' : undefined} />
        </div>
        {error && <p id="tracking-error" className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary track-submit" type="submit">Check status <Icon name="arrow" size={18} /></button>
      </form>
      <div className="demo-ids"><span>Try a demo ID:</span>{demoComplaints.map(item => (
        <button key={item.id} onClick={() => {
          setValue(item.id)
          setError('')
          setResultId(item.id)
        }}>{item.id}</button>
      ))}</div>
      {result && <div className="tracking-result" aria-live="polite">
        <div className="result-header"><strong>{result.id}</strong><StatusBadge status={result.status} /></div>
        <h4>{result.title}</h4>
        <p><Icon name="pin" size={15} /> {Object.hasOwn(result, 'owner') ? result.city : `${result.location}, ${result.city}`}</p>
        <div className="result-update"><small>Latest update · {result.updated}</small><span>{result.progress}</span></div>
        <a className="text-link tracking-details" href={`#complaint/${result.id}`}>View complaint details <Icon name="arrow" size={16} /></a>
      </div>}
    </div>
  </div></section>
}

export function Callout({ onReport }) {
  return <section className="callout-section"><div className="container"><div className="callout"><div className="callout-glow" /><div><span>YOUR VOICE MATTERS</span><h2>See a problem? Let's fix it together.</h2><p>A small report can make a big difference for your neighborhood.</p></div><button className="btn btn-white" onClick={onReport}>Report a problem <Icon name="arrow" size={18} /></button></div></div></section>
}

export function Footer({ onReport }) {
  return <footer className="site-footer"><div className="container"><div className="footer-main"><div className="footer-brand"><Brand /><p>A simpler way for people across Pakistan to report city issues and follow the progress that matters.</p></div><div className="footer-links"><h3>Explore</h3><a href="#top">Home</a><a href="#how-it-works">How it works</a><a href="#track">Track complaint</a><a href="#city-map">City map</a></div><div className="footer-links"><h3>Get involved</h3><button onClick={onReport}>Report a problem</button><a href="#categories">Issue categories</a><a href="#admin">Admin dashboard</a></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} CivicLink Pakistan. Made for better cities.</span><span>Built for communities across Pakistan <span aria-hidden="true">♥</span></span></div></div></footer>
}

const homeSections = new Set(['', 'top', 'how-it-works', 'categories', 'track'])
const getRoute = () => window.location.hash.slice(1)

export function useCivicRoute() {
  const [route, setRoute] = useState(getRoute)
  const [page, parameter, detail] = route.split('?')[0].split('/')
  const isHome = homeSections.has(page)
  useEffect(() => {
    const handleRoute = () => setRoute(getRoute())
    window.addEventListener('hashchange', handleRoute)
    return () => window.removeEventListener('hashchange', handleRoute)
  }, [])

  useEffect(() => {
    const mainHeading = document.querySelector('main h1')
    document.title = isHome ? 'CivicLink Pakistan | Report city issues' : `${mainHeading?.textContent} | CivicLink Pakistan`
    if (isHome && route && route !== 'top') {
      document.getElementById(route)?.scrollIntoView()
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' })
      if (!isHome) mainHeading?.focus({ preventScroll: true })
    }
  }, [route, isHome])
  return { route, page, parameter, detail, isHome }
}

export default function App() {
  const { route, page, parameter, detail, isHome } = useCivicRoute()
  const [user, setUser] = useState(() => readLocal('session', null))
  const [reports, setReports] = useState(() => readLocal('reports', []))
  const [adminChanges, setAdminChanges] = useState(() => readLocal('adminChanges', {}))
  const [submittedId, setSubmittedId] = useState('')

  useEffect(() => {
    const stopWatchingSession = watchLocal('session', null, setUser)
    const stopWatchingReports = watchLocal('reports', [], setReports)
    const stopWatchingChanges = watchLocal('adminChanges', {}, setAdminChanges)
    return () => {
      stopWatchingSession()
      stopWatchingReports()
      stopWatchingChanges()
    }
  }, [])

  const onReport = () => { window.location.hash = 'report' }
  const admin = adminFor(user)
  const complaints = [...reports, ...sampleComplaints].map(report => ({ ...report, ...adminChanges[report.id] }))
    .sort((first, second) => second.created.localeCompare(first.created))
  const myReports = complaints.filter(report => (
    Object.hasOwn(report, 'owner') ? report.owner === (user?.email ?? null) :
      user?.email === demoAccount.email && demoComplaints.some(sample => sample.id === report.id)
  ))

  function logIn(nextUser) {
    writeLocal('session', nextUser)
    setUser(nextUser)
    window.location.hash = adminFor(nextUser) ? 'admin' : 'my-complaints'
  }

  function logOut() {
    writeLocal('session', null)
    setUser(null)
    window.location.hash = 'top'
  }

  function submitReport(fields) {
    const created = new Date().toISOString()
    const complaint = {
      ...fields,
      id: `PK-${cities[fields.city]}-${created.slice(0, 4)}-${crypto.randomUUID().slice(0, 13).replace('-', '').toUpperCase()}`,
      title: fields.category + ' issue',
      owner: user?.email ?? null,
      created,
      updated: formatDate(created),
      status: 'Reported',
      progress: 'Complaint received. A city official will review it shortly.',
    }
    const nextReports = [complaint, ...readLocal('reports', [])]
    writeLocal('reports', nextReports)
    setReports(nextReports)
    setSubmittedId(complaint.id)
    window.location.hash = `complaint/${complaint.id}`
  }

  function updateComplaint(id, changes) {
    const current = [...readLocal('reports', []), ...sampleComplaints].find(report => report.id === id)
    const currentAdmin = adminFor(readLocal('session', null))
    if (!current || !currentAdmin?.cities.includes(current.city)) {
      throw new Error('This complaint is outside your assigned cities.')
    }
    const stored = readLocal('adminChanges', {})
    const previous = stored[id] ?? {}
    let update
    if (Object.hasOwn(changes, 'note')) {
      if (!statuses.includes(changes.status) || !changes.note.trim() || changes.note.length > 600) {
        throw new Error('Select a status and enter a public update of up to 600 characters.')
      }
      const timestamp = new Date().toISOString()
      const date = formatDate(timestamp)
      const note = changes.note.trim()
      update = {
        status: changes.status,
        updated: date,
        progress: note,
        publicUpdates: [
          { status: changes.status, timestamp, date, note },
          ...complaintTimeline({ ...current, ...previous }),
        ],
      }
    } else {
      if (!departments.includes(changes.department) ||
        (changes.staff && !cityStaff[current.city].includes(changes.staff))) {
        throw new Error('Choose a department and staff member from the available options.')
      }
      update = { department: changes.department, staff: changes.staff }
    }
    const next = { ...stored, [id]: { ...previous, ...update } }
    try {
      writeLocal('adminChanges', next)
    } catch {
      throw new Error('This change could not be saved in the browser. Check available storage and try again.')
    }
    setAdminChanges(next)
  }

  let content
  if (isHome) content = <>
    <Hero onReport={onReport} /><Benefits /><HowItWorks />
    <div id="categories"><Categories /></div>
    <TrackSection complaints={complaints} /><Callout onReport={onReport} />
  </>
  else if (['login', 'signup', 'admin-login'].includes(page)) {
    content = <AccountPage key={page} creating={page === 'signup'} adminOnly={page === 'admin-login'} onLogin={logIn} />
  }
  else if (page === 'report') content = <ReportPage key={route} user={user} onSubmit={submitReport}
    initialCategory={categories.find(item => encodeURIComponent(item.title) === parameter)?.title ?? ''} />
  else if (page === 'my-complaints') content = <MyComplaints complaints={myReports} user={user} />
  else if (page === 'city-map') content = <CityMap complaints={complaints} />
  else if (page === 'admin') {
    content = <AdminDashboard admin={admin} complaints={complaints}
      section={['complaints', 'report'].includes(parameter) ? parameter : 'overview'}
      parameter={detail} onSave={updateComplaint} />
  }
  else {
    const complaint = page === 'complaint' && complaints.find(item => item.id === parameter?.toUpperCase())
    content = <ComplaintDetails key={route} complaint={complaint} isOwner={myReports.includes(complaint)}
      justSubmitted={Boolean(complaint && complaint.id === submittedId && myReports.includes(complaint))} />
  }

  return <>
    <div id="top" />
    <Header key={route} route={page} onReport={onReport} user={user} onLogout={logOut} />
    <div className="demo-notice"><div className="container">Demo only. Use fictional details and sample photos.</div></div>
    <main>{content}</main>
    <Footer onReport={onReport} />
  </>
}
