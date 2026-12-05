import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'
import { useSession } from '../context/SessionContext.jsx'
import {
  COOP_TYPES, EMPLOYMENT_TYPES, JOB_DURATIONS, REQUIREMENT_TYPES, SALARY_UNITS, STATUSES, WORK_ARRANGEMENTS,
} from '../lib/constants.js'
import { formatDate, formatSalary, todayISO } from '../lib/format.js'
import { Field, Modal, Select } from './ui.jsx'

const NEW_COMPANY = '__new__'

const blankPosting = () => ({
  company_id: '',
  new_company_name: '',
  new_company_industry: '',
  new_company_website: '',
  platform_id: '',
  job_title: '',
  location: '',
  work_arrangement: 'Hybrid',
  employment_type: 'Co-op',
  coop_type: 'Summer',
  job_duration: '6 months',
  salary_min: '',
  salary_max: '',
  salary_unit: 'hourly',
  posting_url: '',
  date_posted: todayISO(),
  job_description: '',
  qualification: '',
  skills: [],
})

/**
 * Adds an application to the current co-op search, either for a posting that's
 * already in the database or for a new one typed in by hand (the
 * "manually entered records" path from the proposal).
 */
export default function AddApplicationModal({ open, onClose, onCreated }) {
  const { searchId, userId } = useSession()
  const [mode, setMode] = useState('new')
  const [refs, setRefs] = useState(null)
  const [postingId, setPostingId] = useState('')
  const [postingQuery, setPostingQuery] = useState('')
  const [p, setP] = useState(blankPosting)
  const [app, setApp] = useState({ application_date: todayISO(), application_status: 'Applied' })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  useEffect(() => {
    if (!open) return
    setErr(null)
    setP(blankPosting())
    setPostingId('')
    setApp({ application_date: todayISO(), application_status: 'Applied' })
    Promise.all([api.listCompanies(), api.listPlatforms(), api.listSkills(), api.listPostings({ user_id: userId })])
      .then(([companies, platforms, skills, postings]) => setRefs({ companies, platforms, skills, postings }))
      .catch(setErr)
  }, [open, userId])

  const set = (k) => (e) => setP((x) => ({ ...x, [k]: e.target.value }))
  const setA = (k) => (e) => setApp((x) => ({ ...x, [k]: e.target.value }))

  const untracked = useMemo(() => {
    if (!refs) return []
    const q = postingQuery.toLowerCase()
    return refs.postings.filter((x) => !x.application_id && (!q || `${x.company_name} ${x.job_title}`.toLowerCase().includes(q)))
  }, [refs, postingQuery])

  function toggleSkill(skillId) {
    setP((x) => {
      const has = x.skills.find((s) => s.skill_id === skillId)
      return { ...x, skills: has ? x.skills.filter((s) => s.skill_id !== skillId) : [...x.skills, { skill_id: skillId, requirement_type: 'Required' }] }
    })
  }

  async function submit() {
    setErr(null)
    setSaving(true)
    try {
      let pid = Number(postingId)
      if (mode === 'new') {
        if (Number(p.salary_min) > Number(p.salary_max)) throw new Error('Minimum pay can’t be more than maximum pay.')
        let companyId = Number(p.company_id)
        if (p.company_id === NEW_COMPANY) {
          const c = await api.createCompany({
            company_name: p.new_company_name, industry: p.new_company_industry, company_website: p.new_company_website || null,
          })
          companyId = c.company_id
        }
        const created = await api.createPosting({
          company_id: companyId,
          platform_id: Number(p.platform_id),
          job_title: p.job_title.trim(),
          job_description: p.job_description.trim(),
          date_posted: p.date_posted,
          location: p.location || null,
          salary_min: Number(p.salary_min),
          salary_max: Number(p.salary_max),
          employment_type: p.employment_type,
          qualification: p.qualification || null,
          posting_url: p.posting_url.trim(),
          salary_unit: p.salary_unit,
          job_duration: p.job_duration,
          coop_type: p.coop_type,
          work_arrangement: p.work_arrangement,
          skills: p.skills,
        })
        pid = created.posting_id
      } else if (!pid) {
        throw new Error('Pick a posting first.')
      }
      const a = await api.createApplication({ search_id: searchId, posting_id: pid, ...app })
      onCreated?.(a)
    } catch (e) {
      setErr(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Add application"
      onSubmit={submit}
      footer={<>
        {err && <span className="form-error" role="alert">{err.message}</span>}
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving || !refs}>{saving ? 'Saving…' : 'Add application'}</button>
      </>}
    >
      <div className="segmented" role="group" aria-label="Posting source" style={{ marginBottom: 16 }}>
        <button type="button" aria-pressed={mode === 'new'} onClick={() => setMode('new')}>Enter a new posting</button>
        <button type="button" aria-pressed={mode === 'existing'} onClick={() => setMode('existing')}>Pick a saved posting</button>
      </div>

      {!refs ? <p className="muted">Loading…</p> : mode === 'existing' ? (
        <div className="stack" style={{ gap: 10 }}>
          <input className="input" placeholder="Filter postings by company or title" value={postingQuery} onChange={(e) => setPostingQuery(e.target.value)} />
          <div className="card" style={{ maxHeight: 300, overflowY: 'auto' }}>
            {untracked.length === 0 && <p className="muted" style={{ padding: 16 }}>No untracked postings match.</p>}
            {untracked.map((x) => (
              <label key={x.posting_id} className="list-item" style={{ padding: '10px 14px', cursor: 'pointer' }}>
                <input type="radio" name="posting" value={x.posting_id} checked={postingId === String(x.posting_id)} onChange={(e) => setPostingId(e.target.value)} required />
                <div style={{ flex: 1 }}>
                  <div><strong>{x.job_title}</strong></div>
                  <div className="small muted">{x.company_name} · {x.location ?? '—'} · {formatSalary(x.salary_min, x.salary_max, x.salary_unit)}</div>
                </div>
                <span className="small subtle">{x.platform_name} · {formatDate(x.date_posted)}</span>
              </label>
            ))}
          </div>
        </div>
      ) : (
        <div className="form-grid cols-3">
          <div className="form-section-title">Job</div>
          <Field label="Job title" required className="span-2">
            <input className="input" required value={p.job_title} onChange={set('job_title')} placeholder="Software Engineering Co-op" />
          </Field>
          <Field label="Company" required>
            <Select required value={p.company_id} onChange={set('company_id')} placeholder="Choose…"
              options={[...refs.companies.map((c) => [c.company_id, c.company_name]), [NEW_COMPANY, '+ New company']]} />
          </Field>
          {p.company_id === NEW_COMPANY && <>
            <Field label="Company name" required><input className="input" required value={p.new_company_name} onChange={set('new_company_name')} /></Field>
            <Field label="Industry" required><input className="input" required value={p.new_company_industry} onChange={set('new_company_industry')} placeholder="Software" /></Field>
            <Field label="Company website"><input className="input" type="url" value={p.new_company_website} onChange={set('new_company_website')} placeholder="https://" /></Field>
          </>}
          <Field label="Found on" required>
            <Select required value={p.platform_id} onChange={set('platform_id')} placeholder="Choose…" options={refs.platforms.map((x) => [x.platform_id, x.platform_name])} />
          </Field>
          <Field label="Posting link" required className="span-2">
            <input className="input" type="url" required value={p.posting_url} onChange={set('posting_url')} placeholder="https://…" />
          </Field>
          <Field label="Location"><input className="input" value={p.location} onChange={set('location')} placeholder="Boston, MA" /></Field>
          <Field label="Work arrangement" required><Select value={p.work_arrangement} onChange={set('work_arrangement')} options={WORK_ARRANGEMENTS} /></Field>
          <Field label="Date posted" required><input className="input" type="date" required value={p.date_posted} onChange={set('date_posted')} /></Field>

          <div className="form-section-title">Pay and timing</div>
          <Field label="Pay from" required><input className="input" type="number" min="0" step="0.01" required value={p.salary_min} onChange={set('salary_min')} /></Field>
          <Field label="Pay up to" required><input className="input" type="number" min="0" step="0.01" required value={p.salary_max} onChange={set('salary_max')} /></Field>
          <Field label="Per" required><Select value={p.salary_unit} onChange={set('salary_unit')} options={SALARY_UNITS} /></Field>
          <Field label="Employment type" required><Select value={p.employment_type} onChange={set('employment_type')} options={EMPLOYMENT_TYPES} /></Field>
          <Field label="Co-op cycle" required><Select value={p.coop_type} onChange={set('coop_type')} options={COOP_TYPES} /></Field>
          <Field label="Duration" required><Select value={p.job_duration} onChange={set('job_duration')} options={JOB_DURATIONS} /></Field>

          <div className="form-section-title">Details</div>
          <Field label="Job description" required className="span-3">
            <textarea className="textarea" required value={p.job_description} onChange={set('job_description')} placeholder="Paste the job description" />
          </Field>
          <Field label="Qualifications" className="span-3">
            <textarea className="textarea" style={{ minHeight: 60 }} value={p.qualification} onChange={set('qualification')} />
          </Field>
          <div className="field span-3">
            <span>Skills the posting asks for</span>
            <div className="skill-list">
              {refs.skills.map((s) => {
                const chosen = p.skills.find((x) => x.skill_id === s.skill_id)
                return (
                  <button key={s.skill_id} type="button" className="chip" aria-pressed={!!chosen} onClick={() => toggleSkill(s.skill_id)}>
                    {s.skill_name}
                  </button>
                )
              })}
            </div>
            {p.skills.length > 0 && (
              <div className="row-wrap small" style={{ marginTop: 6 }}>
                {p.skills.map((sel) => (
                  <label key={sel.skill_id} className="row small" style={{ gap: 4 }}>
                    {refs.skills.find((s) => s.skill_id === sel.skill_id)?.skill_name}:
                    <select className="select" style={{ height: 26, width: 'auto' }} value={sel.requirement_type}
                      onChange={(e) => setP((x) => ({ ...x, skills: x.skills.map((y) => y.skill_id === sel.skill_id ? { ...y, requirement_type: e.target.value } : y) }))}>
                      {REQUIREMENT_TYPES.map((r) => <option key={r}>{r}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="form-grid" style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
        <div className="form-section-title" style={{ marginTop: 0 }}>Your application</div>
        <Field label="Date applied" required><input className="input" type="date" required value={app.application_date} onChange={setA('application_date')} /></Field>
        <Field label="Status" required><Select value={app.application_status} onChange={setA('application_status')} options={STATUSES} /></Field>
      </div>
    </Modal>
  )
}
