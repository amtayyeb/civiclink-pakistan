import React, { useEffect, useState } from 'react'
import { categories, cityStaff, complaintTimeline, departments, statuses } from './data.js'
import { Field, Icon, PageHeading, showErrors, StatusBadge } from './ui.jsx'

export function AdminNav({ admin, section, connected }) {
  return <aside className="app-panel admin-sidebar">
    <div className="admin-profile">
      <span className="step-icon"><Icon name="shield" size={24} /></span>
      <div><strong>{admin.name}</strong><small>{admin.cities.join(', ')}</small></div>
    </div>
    <nav aria-label="Admin navigation">
      <a href="#admin" aria-current={section === 'overview' ? 'page' : undefined}><Icon name="clipboard" size={18} /> Overview</a>
      <a href="#admin/complaints" aria-current={section === 'complaints' ? 'page' : undefined}><Icon name="search" size={18} /> Complaints</a>
      <a href={connected ? '#admin/map' : '#city-map'} aria-current={section === 'map' ? 'page' : undefined}>
        <Icon name="pin" size={18} /> {connected ? 'Complaint map' : 'City map'}
      </a>
    </nav>
  </aside>
}

function ComplaintTable({ complaints }) {
  return <table className="admin-table" role="table" aria-label="City complaints">
    <thead role="rowgroup">
      <tr role="row">
        <th scope="col" role="columnheader">Complaint</th>
        <th scope="col" role="columnheader">City</th>
        <th scope="col" role="columnheader">Status</th>
        <th scope="col" role="columnheader">Assignment</th>
      </tr>
    </thead>
    <tbody role="rowgroup">
      {complaints.map(report => <tr key={report.id} role="row">
        <td role="cell">
          <a className="report-link" href={`#admin/report/${report.id}`}>
            <span className="complaint-code">{report.id}</span><strong>{report.title}</strong>
          </a>
          <small>{report.category}</small>
        </td>
        <td role="cell">{report.city}</td>
        <td role="cell"><StatusBadge status={report.status} /></td>
        <td role="cell">{report.department || 'Unassigned'}{report.staff && <small>{report.staff}</small>}</td>
      </tr>)}
    </tbody>
  </table>
}

function DashboardOverview({ complaints, counts }) {
  const count = status => counts
    ? (status ? counts[status] : statuses.reduce((total, item) => total + counts[item], 0))
    : complaints.filter(report => !status || report.status === status).length
  return <>
    <PageHeading title="Admin dashboard">Review reports and manage work across your authorized cities.</PageHeading>
    <div className="admin-stats">
      <a className="app-panel admin-stat" href="#admin/complaints">
        <span>All complaints</span><strong>{count()}</strong>
      </a>
      {statuses.map(status => <a className="app-panel admin-stat" key={status} href={`#admin/complaints/${encodeURIComponent(status)}`}>
        <StatusBadge status={status} /><strong>{count(status)}</strong>
      </a>)}
    </div>
    <section className="app-panel admin-table-panel" aria-labelledby="recent-complaints">
      <div className="admin-section-head">
        <h2 id="recent-complaints">Recent complaints</h2>
        <a className="text-link" href="#admin/complaints">View all <Icon name="arrow" size={16} /></a>
      </div>
      {complaints.length ? <ComplaintTable complaints={complaints.slice(0, 5)} /> : <p className="field-hint">There are no complaints in your assigned cities yet.</p>}
    </section>
  </>
}

export function DashboardComplaints({ complaints, admin, initialStatus, loadPage, categoryOptions }) {
  const [filters, setFilters] = useState({ query: '', city: '', category: '', status: initialStatus })
  const [offset, setOffset] = useState(0)
  const [remote, setRemote] = useState({ rows: [], more: false })
  const [busy, setBusy] = useState(Boolean(loadPage))
  const [failure, setFailure] = useState('')
  const [retry, setRetry] = useState(0)
  const query = filters.query.trim().toLowerCase()
  const visible = loadPage ? remote.rows : complaints.filter(report => (
    (!filters.city || report.city === filters.city) &&
    (!filters.category || report.category === filters.category) &&
    (!filters.status || report.status === filters.status) &&
    [report.id, report.title, report.city, report.category].some(value => value.toLowerCase().includes(query))
  ))

  function filter(event) {
    const { name, value } = event.target
    setFilters(previous => ({ ...previous, [name]: value }))
    setOffset(0)
  }

  useEffect(() => {
    if (!loadPage) return
    const controller = new AbortController()
    setBusy(true)
    setFailure('')
    const timeout = setTimeout(async () => {
      try {
        const page = await loadPage(filters, offset, controller.signal)
        if (!controller.signal.aborted) setRemote(page)
      } catch (error) {
        if (!controller.signal.aborted) setFailure(error.message)
      } finally {
        if (!controller.signal.aborted) setBusy(false)
      }
    }, 250)
    return () => { clearTimeout(timeout); controller.abort() }
  }, [loadPage, filters, offset, retry])

  return <>
    <PageHeading title="Manage complaints">Search and filter reports from your authorized cities.</PageHeading>
    <section className="app-panel admin-table-panel" aria-label="Complaints and filters">
      <div className="admin-filters">
        <Field id="admin-search" name="query" label="Search complaints" type="search"
          placeholder={loadPage ? 'Search by complaint ID' : 'Search by ID, title or city'} value={filters.query} onChange={filter} />
        <Field as="select" id="admin-city" name="city" label="City" value={filters.city} onChange={filter}>
          <option value="">Authorized cities</option>{admin.cities.map(city => <option key={city}>{city}</option>)}
        </Field>
        <Field as="select" id="admin-category" name="category" label="Category" value={filters.category} onChange={filter}>
          <option value="">All categories</option>{(categoryOptions ?? categories.map(item => ({ id: item.title, name: item.title })))
            .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Field>
        <Field as="select" id="admin-status" name="status" label="Status" value={filters.status} onChange={filter}>
          <option value="">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}
        </Field>
      </div>
      <div className="admin-section-head admin-results-head">
        <p role="status">{busy ? 'Loading complaints…' : `${visible.length} ${visible.length === 1 ? 'complaint' : 'complaints'}`}</p>
        <button type="button" className="text-link"
          onClick={() => { setOffset(0); setFilters({ query: '', city: '', category: '', status: '' }) }}>Clear filters</button>
      </div>
      {!busy && (failure ? <p className="action-error" role="alert">{failure}{' '}
        <button className="text-link" type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
      </p> : visible.length ? <ComplaintTable complaints={visible} /> : <p className="field-hint">No complaints match your filters.</p>)}
      {loadPage && !failure && <div className="admin-section-head admin-results-head">
        {offset > 0 && <button className="btn btn-secondary" type="button" disabled={busy}
          onClick={() => setOffset(value => value - 25)}>Previous</button>}
        {remote.more && <button className="btn btn-secondary" type="button" disabled={busy}
          onClick={() => setOffset(value => value + 25)}>Next</button>}
      </div>}
    </section>
  </>
}

function AssignmentForm({ complaint, onSave, loadStaff }) {
  const [department, setDepartment] = useState(complaint.department ?? '')
  const [staff, setStaff] = useState((loadStaff ? complaint.staffId : complaint.staff) ?? '')
  const [options, setOptions] = useState([])
  const [staffError, setStaffError] = useState('')
  const [loadingStaff, setLoadingStaff] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!loadStaff || !department) return
    const controller = new AbortController()
    setOptions([])
    setStaffError('')
    setLoadingStaff(true)
    loadStaff(complaint.cityCode, department, controller.signal)
      .then(rows => { if (!controller.signal.aborted) setOptions(rows) })
      .catch(error => { if (!controller.signal.aborted) setStaffError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setLoadingStaff(false) })
    return () => controller.abort()
  }, [loadStaff, complaint.cityCode, department])

  async function assign(event) {
    event.preventDefault()
    setResult(null)
    if (!department) {
      setError('Select a department to assign the complaint.')
      document.getElementById('assign-department')?.focus()
      return
    }
    setSaving(true)
    try {
      await onSave(complaint.id, { department, staff })
      setResult({ text: 'Assignment saved.' })
    } catch (error) {
      setResult({ text: error.message, error: true })
    } finally {
      setSaving(false)
    }
  }

  return <section className="app-panel admin-edit-panel" aria-labelledby="assignment-title">
    <h2 id="assignment-title">Assignment</h2>
    <form className="stack-form" onSubmit={assign} noValidate>
      <Field as="select" id="assign-department" label="Department" required value={department} error={error}
        disabled={saving} onChange={event => {
          setDepartment(event.target.value); setError(''); setResult(null)
          if (loadStaff) { setStaff(''); setOptions([]); setStaffError(''); setLoadingStaff(Boolean(event.target.value)) }
        }}>
        <option value="">Select a department</option>{departments.map(name => <option key={name}>{name}</option>)}
      </Field>
      <Field as="select" id="assign-staff" label="Staff member (optional)" value={staff} disabled={saving || Boolean(loadStaff && (!department || loadingStaff))}
        onChange={event => { setStaff(event.target.value); setResult(null) }}>
        <option value="">{loadingStaff ? 'Loading staff…' : 'Department only'}</option>
        {loadStaff ? options.map(item => <option key={item.id} value={item.id}>{item.name}</option>) :
          (cityStaff[complaint.city] ?? []).map(name => <option key={name}>{name}</option>)}
      </Field>
      {staffError && <p className="action-error" role="alert">{staffError} You can still assign a department.</p>}
      {result && <p className={result.error ? 'action-error' : 'save-feedback'} role={result.error ? 'alert' : 'status'}>{result.text}</p>}
      <button className="btn btn-primary btn-wide" type="submit" disabled={saving || Boolean(loadingStaff && staff)}>Save assignment</button>
    </form>
  </section>
}

function ProgressForm({ complaint, onSave }) {
  const [status, setStatus] = useState(complaint.status)
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState({})
  const [result, setResult] = useState(null)
  const [saving, setSaving] = useState(false)

  async function publish(event) {
    event.preventDefault()
    setResult(null)
    const nextErrors = {}
    if (!status) nextErrors.status = 'Select a status.'
    if (!note.trim()) nextErrors.note = 'Enter a public progress update.'
    if (Object.keys(nextErrors).length) return showErrors(nextErrors, setErrors, 'progress-')
    setSaving(true)
    try {
      await onSave(complaint.id, { status, note: note.trim() })
      setNote('')
      setResult({ text: 'Update published to complaint tracking.' })
    } catch (error) {
      setResult({ text: error.message, error: true })
    } finally {
      setSaving(false)
    }
  }

  return <section className="app-panel admin-edit-panel" aria-labelledby="public-update-title">
    <h2 id="public-update-title">Status and public update</h2>
    <form className="stack-form" onSubmit={publish} noValidate>
      <Field as="select" id="progress-status" label="New status" required value={status} error={errors.status} disabled={saving}
        onChange={event => { setStatus(event.target.value); setErrors(previous => ({ ...previous, status: '' })); setResult(null) }}>
        <option value="">Select a status</option>{statuses.map(name => <option key={name}>{name}</option>)}
      </Field>
      <Field as="textarea" id="progress-note" label="Public progress update" required value={note} error={errors.note}
        rows={4} maxLength={600} hint="This message appears on the citizen tracking page." disabled={saving}
        placeholder="Describe work underway or how the issue was resolved."
        onChange={event => { setNote(event.target.value); setErrors(previous => ({ ...previous, note: '' })); setResult(null) }} />
      {result && <p className={result.error ? 'action-error' : 'save-feedback'} role={result.error ? 'alert' : 'status'}>{result.text}</p>}
      <button className="btn btn-primary btn-wide" type="submit" disabled={saving}>Publish update</button>
    </form>
  </section>
}

function AdminComplaint({ complaint, onSave, loadStaff }) {
  return <>
    <a className="text-link back-link" href="#admin/complaints">← Manage complaints</a>
    <PageHeading title="Review complaint" />
    <article className="app-panel detail-panel">
      <div className="detail-top">
        <p className="complaint-code">{complaint.id}</p><StatusBadge status={complaint.status} />
      </div>
      <h2>{complaint.title}</h2>
      <dl className="detail-meta">
        <div><dt>City</dt><dd>{complaint.city}</dd></div>
        <div><dt>Category</dt><dd>{complaint.category}</dd></div>
        <div><dt>Problem location</dt><dd>{complaint.location}</dd></div>
        <div><dt>Assignment</dt><dd>{complaint.department || 'Unassigned'}{complaint.staff && ` · ${complaint.staff}`}</dd></div>
      </dl>
      <p className="description-text">{complaint.description}</p>
      {complaint.photo && <img className="detail-photo" src={complaint.photo} alt="Submitted problem photo" />}
    </article>
    <div className="admin-edit-grid">
      <AssignmentForm complaint={complaint} onSave={onSave} loadStaff={loadStaff} />
      <ProgressForm complaint={complaint} onSave={onSave} />
    </div>
    <section className="app-panel admin-edit-panel" aria-labelledby="admin-history-title">
      <div className="admin-section-head">
        <h2 id="admin-history-title">Public update history</h2>
        <a className="text-link" href={`#complaint/${complaint.id}`}>Open public view <Icon name="arrow" size={16} /></a>
      </div>
      <ol className="timeline">
        {complaintTimeline(complaint).map((update, index) => (
          <li key={`${update.timestamp ?? update.date}-${index}`}><strong>{update.status}</strong>
            <time dateTime={update.timestamp}>{update.date}</time><p>{update.note}</p>
          </li>
        ))}
      </ol>
    </section>
  </>
}

const adminWorkflow = [
  { icon: 'clipboard', status: 'Reported', title: 'Review incoming reports', detail: 'Check the photo, location and issue details.' },
  { icon: 'pin', status: 'In Progress', title: 'Assign the work', detail: 'Route the complaint to a city department or staff member.' },
  { icon: 'check', status: 'Resolved', title: 'Publish the outcome', detail: 'Share a public progress note so citizens can follow up.' },
]

function AdminAccessPage({ connected, signedIn }) {
  return <div className="app-page admin-access"><div className="container admin-access-grid">
    <section className="admin-access-copy" aria-labelledby="admin-access-title">
      <span className="step-icon"><Icon name="shield" size={25} /></span>
      <h1 id="admin-access-title" tabIndex={-1}>Admin dashboard</h1>
      <p>Review citizen reports, coordinate work across departments, and keep residents informed.</p>
      {signedIn && <p className="admin-access-notice">This account has no city admin assignment. Contact the platform owner for access.</p>}
      <div className="admin-access-actions">
        <a className="btn btn-primary" href="#admin-login">{signedIn ? 'Switch admin account' : 'Admin login'} <Icon name="arrow" size={18} /></a>
        <a className="btn btn-secondary" href="#track">Track a complaint</a>
      </div>
      {!signedIn && <p className="admin-access-hint">{connected ? 'Sign in with your assigned city admin account.' : 'Sign in with a demo admin account.'}</p>}
    </section>
    <section className="admin-workflow" aria-labelledby="admin-workflow-heading">
      <h2 id="admin-workflow-heading">How city teams handle reports</h2>
      <ol>
        {adminWorkflow.map(({ icon, status, title, detail }) => <li key={status}>
          <span className="admin-workflow-icon"><Icon name={icon} size={23} /></span>
          <div><h3>{title}</h3><p>{detail}</p></div>
          <StatusBadge status={status} />
        </li>)}
      </ol>
    </section>
  </div></div>
}

export function AdminDashboard({ admin, complaints, section = 'overview', parameter, onSave, connected = false,
  loadStaff, loadPage, counts, categoryOptions, signedIn = false,
}) {
  if (!admin) return <AdminAccessPage connected={connected} signedIn={signedIn} />

  // This is a local demo. The same city check is enforced again when saving changes.
  const authorized = complaints.filter(report => admin.cities.includes(report.city))
  const complaint = section === 'report' && authorized.find(report => report.id === parameter?.toUpperCase())
  return <div className="app-page">
    <div className="container admin-layout">
      <AdminNav admin={admin} section={section === 'report' ? 'complaints' : section} connected={connected} />
      <div className="admin-main">
        {section === 'overview' && <DashboardOverview complaints={authorized} counts={counts} />}
        {section === 'complaints' && <DashboardComplaints key={parameter} complaints={authorized} admin={admin}
          loadPage={loadPage} categoryOptions={categoryOptions} initialStatus={statuses.find(status => encodeURIComponent(status) === parameter) || ''} />}
        {section === 'report' && (complaint ? <AdminComplaint key={complaint.id} complaint={complaint} onSave={onSave} loadStaff={loadStaff} /> : <>
          <PageHeading title="Complaint unavailable">This complaint is outside your assigned cities or could not be found.</PageHeading>
          <a className="btn btn-secondary" href="#admin/complaints">Return to complaints</a>
        </>)}
      </div>
    </div>
  </div>
}
