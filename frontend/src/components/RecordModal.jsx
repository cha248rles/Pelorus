import { useEffect, useState } from 'react'
import { Field, Modal, Select } from './ui.jsx'

/**
 * A small form builder for the child records (interviews, events, offers).
 * `fields`: [{ name, label, type: 'text'|'date'|'time'|'datetime'|'number'|'textarea'|'select', options, required, span }]
 */
export default function RecordModal({ open, onClose, title, fields, initial, onSave, submitLabel = 'Save' }) {
  const [values, setValues] = useState({})
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  useEffect(() => {
    if (open) {
      setValues(toForm(fields, initial ?? {}))
      setErr(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial])

  async function submit() {
    setSaving(true)
    setErr(null)
    try {
      await onSave(fromForm(fields, values))
    } catch (e) {
      setErr(e)
    } finally {
      setSaving(false)
    }
  }

  const set = (name) => (e) => setValues((v) => ({ ...v, [name]: e.target.value }))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      onSubmit={submit}
      footer={<>
        {err && <span className="form-error" role="alert">{err.message}</span>}
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : submitLabel}</button>
      </>}
    >
      <div className="form-grid">
        {fields.map((f) => (
          <Field key={f.name} label={f.label} required={f.required} className={f.span ? 'span-2' : ''}>
            {f.type === 'textarea' ? (
              <textarea className="textarea" value={values[f.name] ?? ''} onChange={set(f.name)} required={f.required} />
            ) : f.type === 'select' ? (
              <Select value={values[f.name] ?? ''} onChange={set(f.name)} required={f.required} options={f.options}
                placeholder={f.required ? undefined : '—'} />
            ) : (
              <input
                className="input"
                type={f.type === 'datetime' ? 'datetime-local' : f.type ?? 'text'}
                value={values[f.name] ?? ''}
                onChange={set(f.name)}
                required={f.required}
                min={f.min}
              />
            )}
          </Field>
        ))}
      </div>
    </Modal>
  )
}

// Converts between API values and what <input> elements expect.
function toForm(fields, row) {
  const out = {}
  for (const f of fields) {
    let v = row[f.name] ?? f.default ?? ''
    if (f.type === 'time' && v) v = v.slice(0, 5)
    if (f.type === 'datetime' && v) v = v.slice(0, 16)
    out[f.name] = v
  }
  return out
}

function fromForm(fields, values) {
  const out = {}
  for (const f of fields) {
    let v = values[f.name]
    if (v === '') v = null
    else if (f.type === 'time' && v.length === 5) v = `${v}:00`
    else if (f.type === 'datetime' && v.length === 16) v = `${v}:00`
    else if (f.type === 'number') v = Number(v)
    out[f.name] = v
  }
  return out
}
