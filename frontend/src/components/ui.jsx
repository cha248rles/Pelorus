import { useEffect, useRef } from 'react'
import { STATUSES, STATUS_META } from '../lib/constants.js'
import { formatDate, parseDate } from '../lib/format.js'
import { IconAlert, IconX } from './Icons.jsx'

export function statusClass(status) {
  return `st-${STATUS_META[status]?.slug ?? 'applied'}`
}

/** Colored dot + label. The label always shows, so color never carries meaning alone. */
export function StatusBadge({ status }) {
  return (
    <span className={`status ${statusClass(status)}`}>
      <span className="status-dot" aria-hidden="true" />
      {status}
    </span>
  )
}

export function StatusSelect({ value, onChange, disabled, label = 'Application status' }) {
  return (
    <span className={`status-select ${statusClass(value)}`} onClick={(e) => e.stopPropagation()}>
      <span className="status-dot" aria-hidden="true" />
      <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
    </span>
  )
}

export function Field({ label, required, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}{required && <span className="req" aria-hidden="true">*</span>}</span>
      {children}
    </label>
  )
}

export function Select({ options, placeholder, ...props }) {
  return (
    <select className="select" {...props}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => {
        const [value, label] = Array.isArray(o) ? o : [o, o]
        return <option key={value} value={value}>{label}</option>
      })}
    </select>
  )
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="error-banner" role="alert">
      <IconAlert />
      <div style={{ flex: 1 }}>
        <strong>Something went wrong.</strong> {error.message}
      </div>
      {onRetry && <button className="btn btn-sm" onClick={onRetry}>Retry</button>}
    </div>
  )
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Skeleton({ height = 16, width = '100%', style }) {
  return <div className="skeleton" style={{ height, width, ...style }} />
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  )
}

/** A native <dialog> so focus trapping, Esc to close and the backdrop come for free. */
export function Modal({ open, onClose, title, children, footer, wide, onSubmit }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const Body = onSubmit ? 'form' : 'div'
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'wide' : ''}`}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      aria-labelledby="modal-title"
    >
      {open && (
        <Body onSubmit={onSubmit ? (e) => { e.preventDefault(); onSubmit(e) } : undefined} noValidate={false}>
          <div className="modal-head">
            <h2 id="modal-title">{title}</h2>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close">
              <IconX />
            </button>
          </div>
          <div className="modal-body">{children}</div>
          {footer && <div className="modal-foot">{footer}</div>}
        </Body>
      )}
    </dialog>
  )
}

export function DateChip({ date, today }) {
  const d = parseDate(date)
  const cls = date === today ? 'today' : date < today ? 'overdue' : ''
  return (
    <div className={`date-chip ${cls}`} title={formatDate(date, { year: true })}>
      <div className="m">{d.toLocaleString('en-US', { month: 'short' })}</div>
      <div className="d">{d.getDate()}</div>
    </div>
  )
}
