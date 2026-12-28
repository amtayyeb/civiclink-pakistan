import React, { useCallback, useEffect, useRef, useState } from 'react'
import { PageHeading } from './ui.jsx'

const signupKey = 'civiclink-pending-signup'
const pendingLifetime = 24 * 60 * 60 * 1000

export function rememberSignupRequest(request) {
  if (!request) return
  try {
    localStorage.setItem(signupKey, JSON.stringify({ request, until: Date.now() + pendingLifetime }))
  } catch {
    // Browsers that block storage can still confirm using the button.
  }
}

function matchesSignupRequest(request) {
  if (!request) return false
  try {
    const pending = JSON.parse(localStorage.getItem(signupKey))
    return pending?.request === request && pending.until > Date.now()
  } catch {
    return false
  }
}

export function ConfirmEmail({ auth, route, session }) {
  const query = new URLSearchParams(route.slice(route.indexOf('?') + 1))
  const request = query.get('signup_request')
  const token = query.get('token_hash') ?? ''
  const hasToken = /^[A-Za-z0-9_-]{32,128}$/.test(token)
  const [status, setStatus] = useState('')
  const running = useRef(false)
  const autoAttempted = useRef(false)
  const canConfirm = Boolean(auth && hasToken && session === null)

  const confirm = useCallback(async () => {
    if (!canConfirm || running.current) return
    running.current = true
    setStatus('verifying')
    try {
      const { data, error } = await auth.verifyOtp({ token_hash: token, type: 'email' })
      if (error) {
        setStatus(error.code === 'otp_expired' ? 'expired' : 'failed')
        return
      }
      if (!data?.user?.email_confirmed_at) {
        setStatus('failed')
        return
      }
      try {
        if (matchesSignupRequest(request)) localStorage.removeItem(signupKey)
        window.history.replaceState(null, '', '#confirm-email')
      } catch {
        // Confirmation has already succeeded even if browser storage is unavailable.
      }
      setStatus('confirmed')
    } catch {
      setStatus('failed')
    } finally {
      running.current = false
    }
  }, [auth, canConfirm, token, request])

  useEffect(() => {
    if (!canConfirm || !matchesSignupRequest(request)) return
    function confirmWhenVisible() {
      if (autoAttempted.current || document.hidden || document.prerendering) return
      autoAttempted.current = true
      void confirm()
    }
    confirmWhenVisible()
    document.addEventListener('visibilitychange', confirmWhenVisible)
    document.addEventListener('prerenderingchange', confirmWhenVisible)
    return () => {
      document.removeEventListener('visibilitychange', confirmWhenVisible)
      document.removeEventListener('prerenderingchange', confirmWhenVisible)
    }
  }, [canConfirm, confirm, request])

  const busy = status === 'verifying' || session === undefined
  const confirmed = status === 'confirmed'
  const expired = status === 'expired'
  return <div className="app-page"><div className="container app-narrow">
    <PageHeading title={confirmed ? 'Email confirmed' : 'Confirm your email'} icon="shield">
      {confirmed ? 'Your CivicLink account is ready.' : 'Verify your email address to activate your CivicLink account.'}
    </PageHeading>
    <div className="app-panel stack-form">
      {confirmed ? <a className="btn btn-primary btn-wide" href="#my-complaints">Go to My complaints</a>
        : busy ? <p role="status">Checking your confirmation link…</p>
        : !hasToken || expired ? <>
          <p className="action-error" role="alert">This link is invalid or has expired. Open your newest confirmation email or try signing up again to request a new one.</p>
          <a className="btn btn-primary btn-wide" href="#login">Log in if already confirmed</a>
          <a className="text-link" href="#signup">Back to sign up</a>
        </> : !auth ? <p className="action-error" role="alert">Email confirmation is unavailable. Try again later.</p>
        : session ? <p>Log out of your current account before confirming this email.</p>
        : <>
          {status === 'failed' && <p className="action-error" role="alert">Could not confirm your email. Try again in a moment.</p>}
          <button type="button" className="btn btn-primary btn-wide" onClick={confirm}>Confirm email</button>
        </>}
    </div>
  </div></div>
}
