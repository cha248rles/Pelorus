import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client.js'
import { IconChevronLeft, IconEdit, IconExternal, IconPlus, IconTrash } from '../components/Icons.jsx'
import RecordModal from '../components/RecordModal.jsx'
import { EmptyState, ErrorBanner, Skeleton, StatusBadge, StatusSelect, statusClass } from '../components/ui.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import {
  EVENT_STATUSES, EVENT_TYPES, INTERVIEW_RESULTS, INTERVIEW_STATUSES, INTERVIEW_TYPES, OFFER_STATUSES, PROFICIENCY_LEVELS,
} from '../lib/constants.js'
import { formatDate, formatDateTime, formatSalary, formatTime, relativeDay, todayISO } from '../lib/format.js'
import { useApi } from '../lib/useApi.js'

const INTERVIEW_FIELDS = [
  { name: 'interview_date', label: 'Date', type: 'date', required: true },
  { name: 'interview_time', label: 'Time', type: 'time', required: true, default: '10:00' },
  { name: 'interview_type', label: 'Type', type: 'select', options: INTERVIEW_TYPES, default: 'Phone Screen' },
  { name: 'interview_round', label: 'Round', type: 'number', min: 1 },
  { name: 'interview_status', label: 'Status', type: 'select', options: INTERVIEW_STATUSES, default: 'Scheduled' },
  { name: 'interview_result', label: 'Result', type: 'select', options: INTERVIEW_RESULTS, default: 'Pending' },
  { name: 'interview_notes', label: 'Notes', type: 'textarea', span: true },
]

const EVENT_FIELDS = [
  { name: 'event_type', label: 'Type', type: 'select', options: EVENT_TYPES, required: true, default: 'Follow-up' },
  { name: 'event_status', label: 'Status', type: 'select', options: EVENT_STATUSES, default: 'Upcoming' },
  { name: 'event_date', label: 'Date and time', type: 'datetime', span: true },
  { name: 'event_notes', label: 'Notes', type: 'textarea', span: true },
]

const OFFER_FIELDS = [
  { name: 'offer_date', label: 'Offer received', type: 'date', required: true },
  { name: 'decision_deadline', label: 'Decision deadline', type: 'datetime', required: true },
  { name: 'start_date', label: 'Start date', type: 'date', required: true },
  { name: 'end_date', label: 'End date', type: 'date', required: true },
  { name: 'offer_status', label: 'Status', type: 'select', options: OFFER_STATUSES, default: 'Pending' },
  { name: 'offer_notes', label: 'Notes', type: 'textarea', span: true },
]

const RESOURCES = {
  interview: { fields: INTERVIEW_FIELDS, add: api.addInterview, update: api.updateInterview, remove: api.deleteInterview, key: 'interview_id', noun: 'interview' },
  event: { fields: EVENT_FIELDS, add: api.addEvent, update: api.updateEvent, remove: api.deleteEvent, key: 'event_id', noun: 'event' },
  offer: { fields: OFFER_FIELDS, add: api.addOffer, update: api.updateOffer, remove: api.deleteOffer, key: 'offer_id', noun: 'offer' },
}

const LEVEL = Object.fromEntries(PROFICIENCY_LEVELS.map((l, i) => [l, i]))

export default function ApplicationDetail() {
  const { id } = useParams()
  const appId = Number(id)
  const navigate = useNavigate()
  const toast = useToast()
  const { userId, version } = useSession()
  const { data: a, error, loading, reload } = useApi(() => api.getApplication(appId), [appId, version])
  const { data: mySkills } = useApi(() => api.listUserSkills(userId), [userId])
  const [editing, setEditing] = useState(null) // { kind, row }

  const today = todayISO()

  const timeline = useMemo(() => {
    if (!a) return []
    const items = [
      ...a.status_history.map((h) => ({ key: `h${h.history_id}`, when: h.change_time, kind: 'status', h })),
      ...a.events.filter((e) => e.event_date).map((e) => ({ key: `e${e.event_id}`, when: e.event_date, kind: 'event', e })),
      ...a.interviews.map((i) => ({ key: `i${i.interview_id}`, when: `${i.interview_date}T${i.interview_time}`, kind: 'interview', i })),
    ]
    return items.sort((x, y) => y.when.localeCompare(x.when))
  }, [a])

  if (!a) {
    if (error?.status === 404) {
      return <div className="card"><EmptyState title="Application not found" action={<Link className="btn" to="/applications">Back to applications</Link>} /></div>
    }
    return (
      <>
        <ErrorBanner error={error} onRetry={reload} />
        {loading && <div className="stack"><Skeleton height={28} width="40%" /><Skeleton height={200} /></div>}
      </>
    )
  }

  async function changeStatus(status) {
    try {
      await api.updateApplication(appId, { application_status: status })
      toast.success(`Moved to ${status}`)
      reload()
    } catch (e) { toast.error(e) }
  }

  async function onDelete() {
    if (!confirm(`Delete your application to ${a.company_name}? Its interviews, offers and history will be deleted too.`)) return
    try {
      await api.deleteApplication(appId)
      toast.success('Application deleted')
      navigate('/applications')
    } catch (e) { toast.error(e) }
  }

  async function saveRecord(values) {
    const r = RESOURCES[editing.kind]
    if (editing.row) await r.update(editing.row[r.key], values)
    else await r.add(appId, values)
    setEditing(null)
    toast.success(`${editing.row ? 'Updated' : 'Added'} ${r.noun}`)
    reload()
  }

  async function removeRecord(kind, row) {
    const r = RESOURCES[kind]
    if (!confirm(`Delete this ${r.noun}?`)) return
    try {
      await r.remove(row[r.key])
      toast.success(`Deleted ${r.noun}`)
      reload()
    } catch (e) { toast.error(e) }
  }

  async function markEventDone(e) {
    try {
      await api.updateEvent(e.event_id, { event_status: 'Done' })
      reload()
    } catch (err) { toast.error(err) }
  }

  const mine = new Map((mySkills ?? []).map((s) => [s.skill_id, s]))
  const matched = a.skills.filter((s) => mine.has(s.skill_id)).length

  const nextRound = (a.interviews.reduce((m, i) => Math.max(m, i.interview_round ?? 0), 0) || 0) + 1
  const newDefaults = {
    interview: { interview_date: today, interview_round: nextRound },
    event: { event_date: `${today}T09:00` },
    offer: { offer_date: today },
  }

  const actions = (kind, row) => (
    <div className="record-actions">
      <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit ${RESOURCES[kind].noun}`} onClick={() => setEditing({ kind, row })}><IconEdit /></button>
      <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete ${RESOURCES[kind].noun}`} onClick={() => removeRecord(kind, row)}><IconTrash /></button>
    </div>
  )

  return (
    <div className={loading ? 'is-refreshing' : ''}>
      <Link className="back-link" to="/applications"><IconChevronLeft /> Applications</Link>
      <ErrorBanner error={error} onRetry={reload} />

      <div className="detail-head">
        <div>
          <div className="detail-company">
            {a.company_website ? <a href={a.company_website} target="_blank" rel="noreferrer">{a.company_name}</a> : a.company_name}
            <span className="subtle">·</span> <span>{a.industry}</span>
          </div>
          <h1>{a.job_title}</h1>
          <div className="row-wrap muted small" style={{ marginTop: 6 }}>
            <span>Applied {formatDate(a.application_date, { year: true })} via {a.platform_name}</span>
          </div>
        </div>
        <div className="page-actions">
          <StatusSelect value={a.application_status} onChange={changeStatus} />
          <a className="btn" href={a.posting_url} target="_blank" rel="noreferrer"><IconExternal /> Posting</a>
          <button className="btn btn-danger" onClick={onDelete}><IconTrash /> Delete</button>
        </div>
      </div>

      <div className="grid grid-dash">
        <div className="stack">
          <section className="card card-pad">
            <div className="facts">
              <div className="fact"><div className="k">Pay</div><div className="v">{formatSalary(a.salary_min, a.salary_max, a.salary_unit)}</div></div>
              <div className="fact"><div className="k">Location</div><div className="v">{a.location ?? '—'}</div></div>
              <div className="fact"><div className="k">Work arrangement</div><div className="v">{a.work_arrangement}</div></div>
              <div className="fact"><div className="k">Type</div><div className="v">{a.employment_type}</div></div>
              <div className="fact"><div className="k">Cycle</div><div className="v">{a.coop_type} · {a.job_duration}</div></div>
              <div className="fact"><div className="k">Posted</div><div className="v">{formatDate(a.date_posted, { year: true })}</div></div>
            </div>
          </section>

          {a.offers.length > 0 && (
            <section className="card card-pad">
              <div className="section-title">
                <h2>Offer</h2>
                <button className="btn btn-sm" onClick={() => setEditing({ kind: 'offer', row: null })}><IconPlus /> Add</button>
              </div>
              {a.offers.map((o) => (
                <div key={o.offer_id} className="record">
                  <div className="record-head">
                    <div>
                      <div className="row-wrap">
                        <strong>{o.offer_status ?? 'Pending'}</strong>
                        {o.offer_status === 'Pending' && <span className="tag warn">Decide by {formatDateTime(o.decision_deadline)} ({relativeDay(o.decision_deadline.slice(0, 10))})</span>}
                      </div>
                      <div className="small muted">Received {formatDate(o.offer_date)} · {formatDate(o.start_date, { year: true })} – {formatDate(o.end_date, { year: true })}</div>
                    </div>
                    {actions('offer', o)}
                  </div>
                  {o.offer_notes && <p className="small" style={{ marginTop: 8 }}>{o.offer_notes}</p>}
                </div>
              ))}
            </section>
          )}

          <section className="card card-pad">
            <div className="section-title">
              <h2>Interviews</h2>
              <button className="btn btn-sm" onClick={() => setEditing({ kind: 'interview', row: null })}><IconPlus /> Add interview</button>
            </div>
            {a.interviews.length === 0 ? <p className="muted">No interviews yet.</p> : a.interviews.map((i) => (
              <div key={i.interview_id} className="record">
                <div className="record-head">
                  <div>
                    <div className="row-wrap">
                      <strong>{i.interview_round ? `Round ${i.interview_round}` : 'Interview'}{i.interview_type ? ` · ${i.interview_type}` : ''}</strong>
                      {i.interview_status && <span className={`tag ${i.interview_status === 'Scheduled' ? 'match' : ''}`}>{i.interview_status}</span>}
                      {i.interview_result && i.interview_result !== 'Pending' && (
                        <span className={`tag ${i.interview_result === 'Failed' ? 'danger' : ''}`}>{i.interview_result}</span>
                      )}
                    </div>
                    <div className="small muted">
                      {formatDate(i.interview_date, { year: true })} at {formatTime(i.interview_time)}
                      {i.interview_status === 'Scheduled' && ` · ${relativeDay(i.interview_date, today)}`}
                    </div>
                  </div>
                  {actions('interview', i)}
                </div>
                {i.interview_notes && <p className="small prose" style={{ marginTop: 8 }}>{i.interview_notes}</p>}
              </div>
            ))}
          </section>

          <section className="card card-pad">
            <h2 style={{ marginBottom: 10 }}>Job description</h2>
            <p className="prose">{a.job_description}</p>
            {a.qualification && <>
              <h3 style={{ margin: '18px 0 6px' }}>Qualifications</h3>
              <p className="prose">{a.qualification}</p>
            </>}
          </section>
        </div>

        <div className="stack">
          <section className="card card-pad">
            <div className="section-title">
              <h2>Skills match</h2>
              {a.skills.length > 0 && <span className="small muted">{matched} of {a.skills.length}</span>}
            </div>
            {a.skills.length === 0 ? <p className="muted">This posting has no skills listed.</p> : <>
              <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={a.skills.length} aria-valuenow={matched} aria-label="Skills you have">
                <span style={{ width: `${(matched / a.skills.length) * 100}%` }} />
              </div>
              <ul className="list" style={{ marginTop: 8 }}>
                {a.skills.map((s) => {
                  const m = mine.get(s.skill_id)
                  const short = m && s.minimum_proficiency && LEVEL[m.proficiency_level] < LEVEL[s.minimum_proficiency]
                  return (
                    <li key={s.skill_id} className="list-item" style={{ padding: '7px 0', alignItems: 'center' }}>
                      <span style={{ flex: 1 }}>
                        {s.skill_name} <span className="subtle small">{s.requirement_type}{s.minimum_proficiency ? ` · ${s.minimum_proficiency}+` : ''}</span>
                      </span>
                      {m ? <span className={`tag ${short ? 'warn' : 'match'}`}>{m.proficiency_level ?? 'Have it'}</span> : <span className="tag">Missing</span>}
                    </li>
                  )
                })}
              </ul>
            </>}
          </section>

          <section className="card card-pad">
            <div className="section-title">
              <h2>Events and follow-ups</h2>
              <button className="btn btn-sm" onClick={() => setEditing({ kind: 'event', row: null })}><IconPlus /> Add</button>
            </div>
            {a.events.length === 0 ? <p className="muted">Nothing logged. Add a follow-up reminder or an assessment due date.</p> : a.events.map((e) => (
              <div key={e.event_id} className="record">
                <div className="record-head">
                  <div>
                    <div className="row-wrap">
                      <strong>{e.event_type}</strong>
                      {e.event_status && <span className={`tag ${e.event_status === 'Upcoming' ? (e.event_date?.slice(0, 10) < today ? 'danger' : 'match') : ''}`}>
                        {e.event_status === 'Upcoming' && e.event_date?.slice(0, 10) < today ? 'Overdue' : e.event_status}
                      </span>}
                    </div>
                    <div className="small muted">{e.event_date ? formatDateTime(e.event_date) : 'No date'}</div>
                  </div>
                  <div className="row" style={{ gap: 2 }}>
                    {e.event_status === 'Upcoming' && <button className="btn btn-sm btn-ghost" onClick={() => markEventDone(e)}>Mark done</button>}
                    {actions('event', e)}
                  </div>
                </div>
                {e.event_notes && <p className="small" style={{ marginTop: 6 }}>{e.event_notes}</p>}
              </div>
            ))}
            {a.offers.length === 0 && (
              <button className="btn btn-sm btn-ghost" style={{ marginTop: 10 }} onClick={() => setEditing({ kind: 'offer', row: null })}>
                <IconPlus /> Record an offer
              </button>
            )}
          </section>

          <section className="card card-pad">
            <h2 style={{ marginBottom: 14 }}>History</h2>
            <ol className="timeline">
              {timeline.map((t) => (
                <li key={t.key}>
                  {t.kind === 'status' ? <>
                    <span className={`tl-dot ${statusClass(t.h.new_status)}`} aria-hidden="true" />
                    <div className="row-wrap">
                      {t.h.old_status ? <><span className="muted">{t.h.old_status} →</span> <StatusBadge status={t.h.new_status} /></> : <StatusBadge status={t.h.new_status} />}
                    </div>
                  </> : <>
                    <span className="tl-dot hollow" aria-hidden="true" />
                    <div>{t.kind === 'event' ? t.e.event_type : `${t.i.interview_type ?? 'Interview'}${t.i.interview_round ? ` (round ${t.i.interview_round})` : ''}`}</div>
                  </>}
                  <div className="small subtle">{formatDateTime(t.when)}</div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      {editing && (
        <RecordModal
          open
          onClose={() => setEditing(null)}
          title={`${editing.row ? 'Edit' : 'Add'} ${RESOURCES[editing.kind].noun}`}
          fields={RESOURCES[editing.kind].fields}
          initial={editing.row ?? newDefaults[editing.kind]}
          onSave={saveRecord}
          submitLabel={editing.row ? 'Save changes' : 'Add'}
        />
      )}
    </div>
  )
}
