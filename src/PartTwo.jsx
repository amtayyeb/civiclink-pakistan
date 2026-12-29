import { ReportPinPicker } from './MapSurface.jsx'
import React, { useEffect, useRef, useState } from 'react'
import { categories, cities, complaintTimeline, demoAccount, demoAdmins, formatDate, statuses } from './data.js'
import { authenticate, preparePhoto } from './demoStorage.js'
import { Field, Icon, PageHeading, showErrors, StatusBadge } from './ui.jsx'

export function AccountPage({ creating, adminOnly = false, onLogin, accountAuth = authenticate }) {
  const connected = accountAuth !== authenticate
  const [values, setValues] = useState({ name: '', email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const title = adminOnly ? 'Admin login' : creating ? 'Sign up' : 'Log in'

  function update(event) {
    const { name, value } = event.target
    setValues(previous => ({ ...previous, [name]: value }))
    setErrors(previous => ({ ...previous, [name]: '' }))
    setMessage('')
    setNotice('')
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const nextErrors = {}
    const name = values.name.trim()
    const email = values.email.trim().toLowerCase()
    const { password } = values
    if (creating && !name) nextErrors.name = 'Enter your name.'
    if (!email) nextErrors.email = 'Enter your email address.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) nextErrors.email = 'Enter a valid email address.'
    if (!password.trim()) nextErrors.password = 'Enter your password.'
    else if (creating && password.length < 8) nextErrors.password = 'Use at least 8 characters.'
    if (Object.keys(nextErrors).length) return showErrors(nextErrors, setErrors, 'account-')

    setBusy(true)
    setErrors({})
    setMessage('')
    setNotice('')
    try {
      const result = await accountAuth({ name, email, password }, creating, adminOnly)
      if (result.field) showErrors({ [result.field]: result.error }, setErrors, 'account-')
      else if (result.error) setMessage(result.error)
      else if (result.notice) setNotice(result.notice)
      else onLogin(result.user)
    } catch (error) {
      setMessage(connected ? error.message : 'The demo account could not be saved or opened. Allow browser storage and try again.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="app-page">
    <div className="container app-narrow">
      <PageHeading title={title} icon="shield">
        {connected ? (adminOnly ? 'Sign in with your assigned city admin account.' : 'Sign in to keep your submitted reports in one place.') :
          adminOnly ? 'Use a demo city account to review and manage complaints.' :
          creating ? 'Create a demo account to keep your new reports in one place.' : 'Open My Complaints with a demo account.'}
      </PageHeading>
      <div className="app-panel">
        <form className="stack-form" onSubmit={submit} noValidate>
          {creating && <Field id="account-name" name="name" label="Full name" value={values.name}
            autoComplete="name" required maxLength={80} onChange={update} error={errors.name} />}
          <Field id="account-email" name="email" type="email" label="Email address"
            autoComplete={creating ? 'email' : 'username'} required maxLength={150} value={values.email}
            onChange={update} error={errors.email} />
          <Field id="account-password" name="password" type="password" label="Password"
            autoComplete={creating ? 'new-password' : 'current-password'} required maxLength={128}
            value={values.password} hint={creating ? 'Use at least 8 characters.' : undefined}
            onChange={update} error={errors.password} />
          {message && <p className="action-error" role="alert">{message}</p>}
          {notice && <p className="save-feedback" role="status">{notice}</p>}
          <button type="submit" className="btn btn-primary btn-wide" disabled={busy}>
            {busy ? 'Please wait…' : creating ? (connected ? 'Create account' : 'Create demo account') : 'Log in'} <Icon name="arrow" size={17} />
          </button>
        </form>
        {!connected && !creating && (adminOnly ? demoAdmins : [demoAccount]).map(account => (
          <button key={account.email} className="btn btn-secondary btn-wide demo-login" type="button" onClick={() => {
            setValues({ name: account.name, email: account.email, password: account.password })
            setErrors({})
            setMessage('')
          }}>{adminOnly ? `Fill ${account.cities[0]} admin credentials` : 'Fill demo credentials'}</button>
        ))}
        {adminOnly ? <p className="account-switch"><a className="text-link" href="#login">Citizen login</a></p> :
          <p className="account-switch">{creating ? 'Already have an account?' : 'New to CivicLink?'}{' '}
            <a className="text-link" href={creating ? '#login' : '#signup'}>{creating ? 'Log in' : 'Sign up'}</a>
          </p>}
      </div>
      <p className="page-note">{connected ? (import.meta.env.MODE === 'live' ? 'Citizen accounts are optional for reporting.' : 'Use test details in this development environment.') : 'Use fictional details. Demo accounts and reports are saved in this browser.'}</p>
    </div>
  </div>
}

export function ReportPage({ onSubmit, user, initialCategory, catalog, onDraft, searchPlaces, lookupAddress }) {
  const [pin, setPin] = useState(null)
  const [lookingUpAddress, setLookingUpAddress] = useState(false)
  const [lookupMessage, setLookupMessage] = useState('')
  const [values, setValues] = useState({ city: '', location: '', category: initialCategory, description: '', review: false })
  const [photo, setPhoto] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [draftMessage, setDraftMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)
  const addressRequest = useRef(null)
  const canDraft = !catalog || Boolean(onDraft)

  useEffect(() => () => addressRequest.current?.abort(), [])

  function cancelAddressLookup() {
    addressRequest.current?.abort()
    setLookingUpAddress(false)
    setLookupMessage('')
  }

  function update(event) {
    const { name, value, checked } = event.target
    if (name === 'city' || name === 'location') cancelAddressLookup()
    if (name === 'city') setPin(null)
    setValues(previous => ({
      ...previous,
      [name]: name === 'review' ? checked : value,
      review: name === 'review' ? checked : false,
    }))
    setErrors(previous => ({ ...previous, [name]: '', review: '', ...(name === 'city' && { pin: '' }) }))
    setMessage('')
  }

  async function updatePin(value) {
    cancelAddressLookup()
    setPin(value)
    setValues(previous => ({ ...previous, review: false }))
    setErrors(previous => ({ ...previous, pin: '', review: '' }))
    if (!value) return

    const request = new AbortController()
    addressRequest.current = request
    setLookingUpAddress(true)
    setLookupMessage('Looking up the nearest mapped address…')
    try {
      const { address } = await lookupAddress(value, request.signal)
      if (request.signal.aborted) return
      if (!address) {
        setLookupMessage('Pin placed. No nearby address was found. Enter or check the location below.')
        return
      }
      setValues(previous => ({ ...previous, location: address.slice(0, 140).trimEnd(), review: false }))
      setErrors(previous => ({ ...previous, location: '', review: '' }))
      setLookupMessage('Nearest mapped address added. Check or edit it below.')
    } catch {
      if (!request.signal.aborted) setLookupMessage('Pin placed. Address lookup is unavailable. Enter or check the location below.')
    } finally {
      if (!request.signal.aborted) setLookingUpAddress(false)
    }
  }

  async function selectPhoto(event) {
    const file = event.target.files[0]
    if (!file) return
    setUploading(true)
    setPhoto(null)
    setValues(previous => ({ ...previous, review: false }))
    setErrors(previous => ({ ...previous, photo: '', review: '' }))
    try {
      setPhoto({ src: await preparePhoto(file), name: file.name })
    } catch (error) {
      setErrors(previous => ({ ...previous, photo: error.message }))
      fileRef.current.value = ''
    } finally {
      setUploading(false)
    }
  }

  function validateIssue() {
    const nextErrors = {}
    if (!values.city) nextErrors.city = 'Select your city.'
    if (!values.category) nextErrors.category = 'Select an issue category.'
    if (!values.location.trim()) nextErrors.location = 'Enter the problem location.'
    if (!photo) nextErrors.photo = 'Choose a photo of the issue.'
    return nextErrors
  }

  async function generateDraft() {
    if (lookingUpAddress) return
    const nextErrors = validateIssue()
    if (Object.keys(nextErrors).length) return showErrors(nextErrors, setErrors, 'report-')
    setBusy(true)
    setMessage('')
    try {
      const subject = categories.find(item => item.title === values.category)?.subject
      const draft = onDraft
        ? await onDraft({ ...values, photo: photo.src })
        : `I am reporting ${subject} at ${values.location.trim()} in ${values.city}. Please review the attached photo, inspect the location and arrange the appropriate repairs or service.`
      setValues(previous => previous.description || previous.city !== values.city ||
        previous.category !== values.category || previous.location !== values.location
        ? previous : { ...previous, description: draft, review: false })
      setErrors({})
      setDraftMessage('Draft generated. Review it against what you observed.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (uploading || busy || lookingUpAddress) return
    const nextErrors = validateIssue()
    if (!values.description.trim()) nextErrors.description = canDraft ? 'Enter a description or generate a draft.' : 'Enter a description.'
    if (!values.review) nextErrors.review = 'Confirm that you reviewed the complaint.'
    if (Object.keys(nextErrors).length) return showErrors(nextErrors, setErrors, 'report-')
    setBusy(true)
    setMessage('')
    try {
      await onSubmit({
        city: values.city,
        location: values.location.trim(),
        category: values.category,
        description: values.description.trim(),
        photo: photo.src,
        pin,
      })
    } catch (error) {
      if (catalog && error.fields) {
        const { reviewed, ...fields } = error.fields
        showErrors(reviewed ? { ...fields, review: reviewed } : fields, setErrors, 'report-')
      } else {
        setMessage(catalog ? error.message : 'The report could not be saved in this browser. Check available storage or try a smaller photo.')
      }
    } finally {
      setBusy(false)
    }
  }

  return <div className="app-page">
    <div className="container app-medium">
      <PageHeading title="Report a problem">Tell us where the issue is and include a photo so the city team can understand it.</PageHeading>
      <div className="app-panel">
        <div className="panel-intro"><h2>Issue details</h2><p>{user ? `Reporting as ${user.name}.` : 'You can submit this report as a guest.'} {catalog ? 'The map pin is optional.' : 'All fields are required.'}</p></div>
        <form className="stack-form" onSubmit={submit} noValidate>
          <div className="form-columns">
            <Field as="select" id="report-city" name="city" label="City" value={values.city} onChange={update} required error={errors.city}>
              <option value="">Select a city</option>
              {(catalog ? catalog.cities.map(city => city.name) : Object.keys(cities)).map(city => <option key={city}>{city}</option>)}
            </Field>
            <Field as="select" id="report-category" name="category" label="Category" value={values.category} onChange={update} required error={errors.category}>
              <option value="">Select a category</option>
              {(catalog ? catalog.categories : categories.map(category => ({ id: category.title, name: category.title })))
                .map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </Field>
          </div>
          {catalog && values.city && <ReportPinPicker key={values.city}
            cityCode={catalog.cities.find(city => city.name === values.city)?.code}
            pin={pin} onChange={updatePin} searchPlaces={searchPlaces} lookupMessage={lookupMessage}
            error={errors.pin} disabled={busy || uploading} />}
          <Field id="report-location" name="location" label="Problem location" placeholder="Street, area or nearby landmark"
            value={values.location} onChange={update} maxLength={140} required error={errors.location} />
          <div className="photo-field">
            <div className="upload-box">
              <span className="step-icon"><Icon name="camera" size={23} /></span>
              <div className="form-field">
                <label htmlFor="report-photo">Problem photo</label>
                <p className="field-hint" id="report-photo-hint">JPG, PNG or WebP, up to 8 MB.</p>
                <input id="report-photo" type="file" ref={fileRef} accept="image/jpeg,image/png,image/webp" required
                  aria-invalid={Boolean(errors.photo)} aria-describedby={errors.photo ? 'report-photo-hint report-photo-error' : 'report-photo-hint'}
                  onChange={selectPhoto} disabled={uploading || busy} />
              </div>
            </div>
            {errors.photo && <p className="form-error" role="alert" id="report-photo-error">{errors.photo}</p>}
            {uploading && <p className="field-hint" role="status">Preparing photo…</p>}
            {photo && <div className="photo-preview">
              <img src={photo.src} alt="Preview of the problem photo" />
              <div>
                <p>{photo.name}</p>
                <button className="text-link" type="button" disabled={busy} onClick={() => {
                  setPhoto(null)
                  setValues(previous => ({ ...previous, review: false }))
                  fileRef.current.value = ''
                  fileRef.current.focus()
                }}>Remove photo</button>
              </div>
            </div>}
          </div>
          <div className="draft-section">
            <div className="draft-head">
              <h2>Complaint description</h2>
              {canDraft && <button className="btn btn-secondary" type="button" onClick={generateDraft}
                disabled={uploading || busy || lookingUpAddress || Boolean(values.description.trim())}>
                <Icon name="spark" size={17} /> {catalog ? 'Generate AI draft' : 'Generate demo draft'}
              </button>}
            </div>
            <Field as="textarea" id="report-description" name="description" label="Editable description"
              rows={5} maxLength={1500} value={values.description} onChange={update} required error={errors.description}
              placeholder="Describe what you observed and how it affects the area." />
            <p className="field-hint">{catalog
              ? (canDraft ? 'Review and edit the AI draft before submitting.' : 'Write and review the description before submitting.')
              : 'The demo uses your form entries to draft text. Review it before submitting.'}</p>
            {draftMessage && <p className="draft-message" role="status">{draftMessage}</p>}
          </div>
          <div className="form-field">
            <label className="review-check" htmlFor="report-review">
              <input id="report-review" name="review" type="checkbox" checked={values.review} onChange={update} required
                aria-invalid={Boolean(errors.review)} aria-describedby={errors.review ? 'report-review-error' : undefined} />
              I have reviewed the complaint and confirmed the details.
            </label>
            {errors.review && <p className="form-error" role="alert" id="report-review-error">{errors.review}</p>}
          </div>
          {message && <p className="action-error" role="alert">{message}</p>}
          <button className="btn btn-primary btn-wide" type="submit" disabled={uploading || busy || lookingUpAddress}>Submit complaint <Icon name="arrow" size={17} /></button>
        </form>
      </div>
    </div>
  </div>
}

export function MyComplaints({ complaints, user, connected = false }) {
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const search = query.trim().toLowerCase()
  const visible = complaints.filter(item => (
    (!status || item.status === status) && [item.id, item.title, item.city, item.category].some(value => value.toLowerCase().includes(search))
  ))
  return <div className="app-page">
    <div className="container app-list">
      <div className="list-heading">
        <PageHeading title="My complaints">
          {user ? `Reports saved for ${user.name}${connected ? '.' : ' in this browser.'}` : 'Guest reports you submitted in this browser.'}
        </PageHeading>
        <a className="btn btn-primary" href="#report">Report a problem <Icon name="arrow" size={17} /></a>
      </div>
      {!user && <p className="list-note"><a href="#login" className="text-link">Log in</a> to see reports saved to your {connected ? 'account' : 'demo account'}.</p>}
      {complaints.length > 0 && <div className="app-panel list-filters">
        <Field id="my-query" type="search" label="Search complaints" placeholder="Try a city, issue or complaint ID"
          value={query} onChange={event => setQuery(event.target.value)} />
        <Field as="select" id="my-status" label="Status" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {statuses.map(item => <option key={item}>{item}</option>)}
        </Field>
      </div>}
      {visible.length ? <ul className="complaint-list">
        {visible.map(item => <li key={item.id}>
          <a className="app-panel complaint-row" href={`#complaint/${item.id}`}>
            <span className="step-icon"><Icon name={categories.find(category => category.title === item.category)?.icon || 'clipboard'} size={23} /></span>
            <div className="row-summary">
              <span className="complaint-code">{item.id}</span>
              <h2>{item.title}</h2>
              <p>{item.city} · {formatDate(item.created)}</p>
            </div>
            <StatusBadge status={item.status} />
            <Icon name="arrow" className="row-arrow" size={19} />
          </a>
        </li>)}
      </ul> : <div className="app-panel empty-complaints">
        <span className="step-icon"><Icon name="clipboard" size={25} /></span>
        <h2>{complaints.length ? 'No matching complaints' : 'No complaints yet'}</h2>
        <p>{complaints.length ? 'Try a different search or status.' : 'Your submitted reports will appear here.'}</p>
        {complaints.length > 0 && <button className="btn btn-secondary" onClick={() => { setQuery(''); setStatus('') }}>Clear filters</button>}
      </div>}
    </div>
  </div>
}

export function ComplaintDetails({ complaint, isOwner, justSubmitted, showPrivate }) {
  const [copyNotice, setCopyNotice] = useState('')
  if (!complaint) return <div className="app-page"><div className="container app-medium">
    <PageHeading title="Complaint not found">Check the complaint ID and try again.</PageHeading>
    <a className="btn btn-primary" href="#track">Track a complaint <Icon name="arrow" size={17} /></a>
  </div></div>

  const showFullDetails = showPrivate ?? (isOwner || !Object.hasOwn(complaint, 'owner'))
  const posted = formatDate(complaint.created)

  async function copyId() {
    try {
      await navigator.clipboard.writeText(complaint.id)
      setCopyNotice('Complaint ID copied.')
    } catch {
      setCopyNotice('Select and copy the complaint ID above.')
    }
  }

  return <div className="app-page">
    <div className="container app-medium">
      <a className="text-link back-link" href={isOwner ? '#my-complaints' : '#track'}>
        ← {isOwner ? 'My complaints' : 'Track a complaint'}
      </a>
      <PageHeading title="Complaint details" />
      {justSubmitted && <div className="success-banner" role="status">
        <Icon name="check" size={22} /><div><strong>Complaint submitted</strong><p>Save your complaint ID to check its progress later.</p></div>
      </div>}
      <article className="app-panel detail-panel">
        <div className="detail-top">
          <div><span className="field-hint">Complaint ID</span><p className="complaint-code">{complaint.id}</p></div>
          <StatusBadge status={complaint.status} />
        </div>
        <button className="btn btn-secondary copy-button" type="button" onClick={copyId}>Copy ID</button>
        {copyNotice && <p className="field-hint" role="status">{copyNotice}</p>}
        <h2>{complaint.title}</h2>
        <dl className="detail-meta">
          <div><dt>City</dt><dd>{complaint.city}</dd></div>
          <div><dt>Category</dt><dd>{complaint.category}</dd></div>
          <div><dt>Reported on</dt><dd>{posted}</dd></div>
          {showFullDetails && <div><dt>Problem location</dt><dd>{complaint.location}</dd></div>}
        </dl>
        {showFullDetails && <>
          <h3>Description</h3>
          <p className="description-text">{complaint.description}</p>
          {complaint.photo && <img className="detail-photo" src={complaint.photo} alt="Submitted problem photo" />}
        </>}
      </article>
      <section className="app-panel detail-panel" aria-labelledby="progress-title">
        <h2 id="progress-title">Public progress updates</h2>
        <ol className="timeline">
          {complaintTimeline(complaint).map((update, index) => (
            <li key={`${update.timestamp ?? update.date}-${index}`}>
              <strong>{update.status}</strong><time dateTime={update.timestamp}>{update.date}</time><p>{update.note}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  </div>
}
