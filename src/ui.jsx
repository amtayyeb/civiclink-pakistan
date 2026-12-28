import React from "react"

export function Icon({ name, size = 20, strokeWidth = 1.9, className = '' }) {
  const paths = {
    arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    arrowUp: <><path d="M7 17 17 7" /><path d="M8 7h9v9" /></>,
    chevron: <path d="m6 9 6 6 6-6" />,
    menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
    close: <><path d="M5 5l14 14M19 5 5 19" /></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    camera: <><path d="M4 7h3l2-3h6l2 3h3v12H4z" /><circle cx="12" cy="13" r="3" /></>,
    clipboard: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4.5h6M8.5 10h7M8.5 14h7M8.5 18h4" /></>,
    check: <path d="m5 12 4.5 4.5L19 7" />,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></>,
    road: <><path d="M7 3 3 21M17 3l4 18M12 4v3M12 11v3M12 18v2" /></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6" /></>,
    light: <><path d="M9 18h6M10 21h4M8 15c-1.3-1.1-2-2.6-2-4.3a6 6 0 0 1 12 0c0 1.7-.7 3.2-2 4.3-.8.7-1 1.6-1 3H9c0-1.4-.2-2.3-1-3Z" /></>,
    water: <path d="M12 2c3.1 4.4 7 8.7 7 12a7 7 0 1 1-14 0c0-3.3 3.9-7.6 7-12Z" />,
    shield: <><path d="M12 2 4 5v6c0 5.2 3.2 9.2 8 11 4.8-1.8 8-5.8 8-11V5z" /><path d="m9 12 2 2 4-4" /></>,
    spark: <><path d="m12 2 1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z" /><path d="m19 17 .5 1.5L21 19l-1.5.5L19 21l-.5-1.5L17 19l1.5-.5z" /></>,
  }
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

export function StatusBadge({ status }) {
  const modifier = status === 'Resolved' ? 'resolved' : status === 'In Progress' ? 'progress' : 'reported'
  return <span className={`status-badge ${modifier}`}><span className="status-dot" />{status}</span>
}


export function PageHeading({ title, children, icon }) {
  return <div className="page-heading">
    {icon && <span className="step-icon"><Icon name={icon} size={25} /></span>}
    <h1 tabIndex={-1}>{title}</h1>
    {children && <p>{children}</p>}
  </div>
}

export function Field({ id, label, error, hint, as: Element = 'input', children, ...props }) {
  return <div className="form-field">
    <label htmlFor={id}>{label}</label>
    <Element id={id} className="form-control" aria-invalid={Boolean(error)}
      aria-describedby={[hint && id + '-hint', error && id + '-error'].filter(Boolean).join(' ') || undefined}
      {...props}>{children}</Element>
    {hint && <p className="field-hint" id={id + '-hint'}>{hint}</p>}
    {error && <p className="form-error" id={id + '-error'} role="alert">{error}</p>}
  </div>
}

export function showErrors(errors, setErrors, prefix) {
  setErrors(errors)
  const first = Object.keys(errors)[0]
  if (first) document.getElementById(prefix + first)?.focus()
}
