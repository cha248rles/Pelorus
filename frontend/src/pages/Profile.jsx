import { useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { IconPlus, IconTrash } from '../components/Icons.jsx'
import RecordModal from '../components/RecordModal.jsx'
import { ErrorBanner, Field, PageHeader, Select, Skeleton } from '../components/ui.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { authErrorMessage } from '../lib/authConfig.js'
import { useToast } from '../context/ToastContext.jsx'
import { PROFICIENCY_LEVELS, SEARCH_STATUSES, SEARCH_TYPES } from '../lib/constants.js'
import { formatDate, plural, todayISO } from '../lib/format.js'
import { useApi } from '../lib/useApi.js'

const SEARCH_FIELDS = [
  { name: 'coop_number', label: 'Co-op number', type: 'number', required: true, min: 1 },
  { name: 'search_type', label: 'Type', type: 'select', options: SEARCH_TYPES, required: true, default: 'Co-op' },
  { name: 'search_start_date', label: 'Started', type: 'date', required: true },
  { name: 'search_end_date', label: 'Ended', type: 'date' },
  { name: 'search_status', label: 'Status', type: 'select', options: SEARCH_STATUSES, required: true, default: 'Active' },
]

export default function Profile() {
  const { userId, user, searches, refresh, setSearchId } = useSession()
  const toast = useToast()

  return (
    <>
      <PageHeader title="Profile" subtitle="Your details, skills and co-op searches" />
      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          {user ? <UserForm user={user} onSaved={() => { refresh(); toast.success('Profile saved') }} /> : <div className="card card-pad"><Skeleton height={200} /></div>}
          <Searches searches={searches} userId={userId} onChanged={refresh} onSelect={setSearchId} />
        </div>
        <div className="stack">
          <Skills userId={userId} />
          <DeleteAccount />
        </div>
      </div>
    </>
  )
}

function UserForm({ user, onSaved }) {
  const [v, setV] = useState(user)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  useEffect(() => setV(user), [user])
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }))
  const dirty = JSON.stringify(v) !== JSON.stringify(user)

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setErr(null)
    try {
      await api.updateUser(user.user_id, {
        first_name: v.first_name, last_name: v.last_name, major: v.major,
        graduation_year: v.graduation_year ? Number(v.graduation_year) : null, degree_level: v.degree_level, school: v.school,
      })
      onSaved()
    } catch (ex) {
      setErr(ex)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="card card-pad" onSubmit={save}>
      <h2 style={{ marginBottom: 14 }}>About you</h2>
      <div className="form-grid">
        <Field label="First name" required><input className="input" required value={v.first_name ?? ''} onChange={set('first_name')} /></Field>
        <Field label="Last name" required><input className="input" required value={v.last_name ?? ''} onChange={set('last_name')} /></Field>
        <Field label="Email" className="span-2">
          <input className="input" type="email" value={v.email ?? ''} readOnly aria-describedby="email-help" />
          <small id="email-help" className="muted">This is the email you sign in with, so it can&apos;t be changed here.</small>
        </Field>
        <Field label="School" className="span-2"><input className="input" value={v.school ?? ''} onChange={set('school')} /></Field>
        <Field label="Major"><input className="input" value={v.major ?? ''} onChange={set('major')} /></Field>
        <Field label="Degree"><Select value={v.degree_level ?? ''} onChange={set('degree_level')} placeholder="—" options={["Bachelor's", "Master's", 'PhD', 'Associate']} /></Field>
        <Field label="Graduation year"><input className="input" type="number" min="2000" max="2100" value={v.graduation_year ?? ''} onChange={set('graduation_year')} /></Field>
      </div>
      <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
        {err && <span className="form-error">{err.message}</span>}
        <button type="button" className="btn" disabled={!dirty} onClick={() => setV(user)}>Reset</button>
        <button className="btn btn-primary" disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}

function Searches({ searches, userId, onChanged, onSelect }) {
  const toast = useToast()
  const [editing, setEditing] = useState(null) // { row } or { row: null } for new
  const nextNumber = searches.reduce((m, s) => Math.max(m, s.coop_number), 0) + 1

  async function save(values) {
    if (editing.row) await api.updateSearch(editing.row.search_id, values)
    else {
      const s = await api.createSearch(userId, values)
      onSelect(s.search_id)
    }
    setEditing(null)
    toast.success(editing.row ? 'Search updated' : 'New co-op search started')
    onChanged()
  }

  return (
    <section className="card card-pad">
      <div className="section-title">
        <h2>Co-op searches</h2>
        <button className="btn btn-sm" onClick={() => setEditing({ row: null })}><IconPlus /> New search</button>
      </div>
      <p className="muted small" style={{ marginBottom: 10 }}>Each co-op cycle keeps its own applications and stats.</p>
      {searches.map((s) => (
        <div key={s.search_id} className="record">
          <div className="record-head">
            <div>
              <div className="row-wrap">
                <strong>Co-op #{s.coop_number}</strong>
                <span className={`tag ${s.search_status === 'Active' ? 'match' : ''}`}>{s.search_status}</span>
              </div>
              <div className="small muted">
                {s.search_type} · {formatDate(s.search_start_date, { year: true })} – {s.search_end_date ? formatDate(s.search_end_date, { year: true }) : 'now'} · {plural(s.application_count ?? 0, 'application')}
              </div>
            </div>
            <button className="btn btn-sm btn-ghost" onClick={() => setEditing({ row: s })}>Edit</button>
          </div>
        </div>
      ))}
      {editing && (
        <RecordModal
          open
          onClose={() => setEditing(null)}
          title={editing.row ? `Edit co-op #${editing.row.coop_number}` : 'New co-op search'}
          fields={SEARCH_FIELDS}
          initial={editing.row ?? { coop_number: nextNumber, search_start_date: todayISO() }}
          onSave={save}
        />
      )}
    </section>
  )
}

function Skills({ userId }) {
  const toast = useToast()
  const { data, error, reload } = useApi(async () => {
    const [mine, all] = await Promise.all([api.listUserSkills(userId), api.listSkills()])
    return { mine, all }
  }, [userId])
  const [adding, setAdding] = useState({ skill: '', level: 'Intermediate', years: '' })

  if (!data) return <div className="card card-pad"><ErrorBanner error={error} onRetry={reload} /><Skeleton height={240} /></div>

  const have = new Set(data.mine.map((s) => s.skill_id))
  const available = data.all.filter((s) => !have.has(s.skill_id))

  async function update(skillId, changes) {
    const current = data.mine.find((s) => s.skill_id === skillId)
    try {
      await api.setUserSkill(userId, skillId, { proficiency_level: current.proficiency_level, years_experience: current.years_experience, ...changes })
      reload()
    } catch (e) { toast.error(e) }
  }

  async function remove(skillId) {
    try {
      await api.removeUserSkill(userId, skillId)
      reload()
    } catch (e) { toast.error(e) }
  }

  async function add(e) {
    e.preventDefault()
    const name = adding.skill.trim()
    if (!name) return
    try {
      // Reuse an existing skill if the name matches, otherwise create it.
      let skill = data.all.find((s) => s.skill_name.toLowerCase() === name.toLowerCase())
      if (!skill) skill = await api.createSkill({ skill_name: name })
      await api.setUserSkill(userId, skill.skill_id, {
        proficiency_level: adding.level, years_experience: adding.years === '' ? null : Number(adding.years),
      })
      setAdding({ skill: '', level: 'Intermediate', years: '' })
      toast.success(`Added ${skill.skill_name}`)
      reload()
    } catch (ex) { toast.error(ex) }
  }

  return (
    <section className="card card-pad">
      <div className="section-title"><h2>Skills</h2><span className="small muted">{data.mine.length}</span></div>
      <p className="muted small" style={{ marginBottom: 12 }}>Used to score how well postings match you.</p>

      <form onSubmit={add} className="row-wrap" style={{ marginBottom: 14, alignItems: 'flex-end' }}>
        <Field label="Skill" className="" >
          <input className="input" list="skill-options" value={adding.skill} onChange={(e) => setAdding((a) => ({ ...a, skill: e.target.value }))} placeholder="e.g. TypeScript" style={{ width: 170 }} />
          <datalist id="skill-options">{available.map((s) => <option key={s.skill_id} value={s.skill_name} />)}</datalist>
        </Field>
        <Field label="Level">
          <Select value={adding.level} onChange={(e) => setAdding((a) => ({ ...a, level: e.target.value }))} options={PROFICIENCY_LEVELS} style={{ width: 140 }} />
        </Field>
        <Field label="Years">
          <input className="input" type="number" min="0" step="0.5" value={adding.years} onChange={(e) => setAdding((a) => ({ ...a, years: e.target.value }))} style={{ width: 80 }} />
        </Field>
        <button className="btn btn-primary" disabled={!adding.skill.trim()}><IconPlus /> Add</button>
      </form>

      <table className="table">
        <thead><tr><th>Skill</th><th>Level</th><th>Years</th><th><span className="sr-only">Remove</span></th></tr></thead>
        <tbody>
          {data.mine.map((s) => (
            <tr key={s.skill_id}>
              <td><div className="cell-title">{s.skill_name}</div><div className="cell-sub">{s.skill_category ?? ''}</div></td>
              <td>
                <select className="select" style={{ height: 30, width: 140 }} aria-label={`${s.skill_name} level`} value={s.proficiency_level ?? ''} onChange={(e) => update(s.skill_id, { proficiency_level: e.target.value || null })}>
                  <option value="">—</option>
                  {PROFICIENCY_LEVELS.map((l) => <option key={l}>{l}</option>)}
                </select>
              </td>
              <td>
                <input className="input num" style={{ height: 30, width: 72 }} type="number" min="0" step="0.5" aria-label={`${s.skill_name} years`}
                  defaultValue={s.years_experience ?? ''}
                  onBlur={(e) => {
                    const v = e.target.value === '' ? null : Number(e.target.value)
                    if (v !== (s.years_experience == null ? null : Number(s.years_experience))) update(s.skill_id, { years_experience: v })
                  }} />
              </td>
              <td className="right">
                <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${s.skill_name}`} onClick={() => remove(s.skill_id)}><IconTrash /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function DeleteAccount() {
  const auth = useAuth()
  const { user, searches } = useSession()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const total = searches.reduce((n, s) => n + (s.application_count ?? 0), 0)

  async function onDelete() {
    const typed = prompt(
      `This permanently deletes your profile, ${plural(searches.length, 'co-op search', 'co-op searches')} and ${plural(total, 'application')}, `
      + `and your sign-in account. Job postings stay.\n\nType your email (${user.email}) to confirm.`,
    )
    if (typed === null) return
    if (typed.trim().toLowerCase() !== user.email.toLowerCase()) {
      setErr("That doesn't match your email, so nothing was deleted.")
      return
    }
    setBusy(true)
    setErr(null)
    try {
      await api.deleteMe()
      // The data is gone; now remove the sign-in account (this also signs out).
      try {
        await auth.deleteAccount()
      } catch (e) {
        await auth.signOut()
        if (e.code !== 'auth/requires-recent-login') throw e
      }
    } catch (e) {
      setErr(authErrorMessage(e) ?? e.message)
      setBusy(false)
    }
  }

  return (
    <section className="card card-pad">
      <h2 style={{ marginBottom: 6 }}>Delete account</h2>
      <p className="muted small" style={{ marginBottom: 12 }}>
        Permanently deletes your profile, co-op searches, applications, interviews and offers, and your sign-in account.
      </p>
      {err && <p className="form-error" role="alert" style={{ marginBottom: 10 }}>{err}</p>}
      <button className="btn btn-danger" onClick={onDelete} disabled={busy || !user}>
        <IconTrash /> {busy ? 'Deleting…' : 'Delete my account'}
      </button>
    </section>
  )
}
