import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { IconExternal, IconSearch } from '../components/Icons.jsx'
import { EmptyState, ErrorBanner, Modal, PageHeader, Select, Skeleton } from '../components/ui.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { WORK_ARRANGEMENTS } from '../lib/constants.js'
import { formatDate, formatSalary, plural, todayISO } from '../lib/format.js'
import { useApi } from '../lib/useApi.js'

/** Share of a posting's required skills the user already has (0–1), or null if it lists none. */
function matchScore(posting, mine) {
  const req = posting.skills.filter((s) => s.requirement_type === 'Required')
  const pool = req.length ? req : posting.skills
  if (!pool.length) return null
  return pool.filter((s) => mine.has(s.skill_id)).length / pool.length
}

export default function Postings() {
  const { userId, searchId, search, version } = useSession()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [arrangement, setArrangement] = useState('')
  const [show, setShow] = useState('untracked')
  const [sort, setSort] = useState('match')
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(null)

  const { data, error, loading, reload } = useApi(async () => {
    const [postings, mySkills] = await Promise.all([
      api.listPostings({ user_id: userId, q, work_arrangement: arrangement }),
      api.listUserSkills(userId),
    ])
    return { postings, mine: new Set(mySkills.map((s) => s.skill_id)) }
  }, [userId, q, arrangement, version])

  const rows = useMemo(() => {
    if (!data) return []
    const list = data.postings
      .filter((p) => show === 'all' || (show === 'tracked' ? p.application_id : !p.application_id))
      .map((p) => ({ ...p, match: matchScore(p, data.mine) }))
    if (sort === 'match') list.sort((a, b) => (b.match ?? -1) - (a.match ?? -1) || b.date_posted.localeCompare(a.date_posted))
    if (sort === 'pay') list.sort((a, b) => Number(b.salary_max) - Number(a.salary_max))
    return list
  }, [data, show, sort])

  async function track(p) {
    if (!searchId) return
    setBusy(p.posting_id)
    try {
      await api.createApplication({ search_id: searchId, posting_id: p.posting_id, application_date: todayISO(), application_status: 'Applied' })
      toast.success(`Tracking ${p.company_name} · ${p.job_title}`)
      setOpen(null)
      reload()
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Job postings"
        subtitle="Postings in the database, from job boards and manual entry. Track one to add it to your applications."
      />
      <div className="filters">
        <div className="search-input">
          <IconSearch />
          <input className="input" type="search" placeholder="Search title, company or location" aria-label="Search postings" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="segmented" role="group" aria-label="Show">
          {[['untracked', 'Not tracked'], ['tracked', 'Tracked'], ['all', 'All']].map(([v, l]) => (
            <button key={v} aria-pressed={show === v} onClick={() => setShow(v)}>{l}</button>
          ))}
        </div>
        <Select style={{ width: 'auto' }} aria-label="Work arrangement" value={arrangement} onChange={(e) => setArrangement(e.target.value)} placeholder="Any arrangement" options={WORK_ARRANGEMENTS} />
        <Select style={{ width: 'auto' }} aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}
          options={[['match', 'Best skills match'], ['recent', 'Newest'], ['pay', 'Highest pay']]} />
        {data && <span className="muted small">{plural(rows.length, 'posting')}</span>}
      </div>
      <ErrorBanner error={error} onRetry={reload} />

      {!data ? (
        <div className="card card-pad stack">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={40} />)}</div>
      ) : rows.length === 0 ? (
        <div className="card"><EmptyState title="No postings match">Try a different search.</EmptyState></div>
      ) : (
        <div className={`card table-wrap ${loading ? 'is-refreshing' : ''}`}>
          <table className="table">
            <thead>
              <tr><th>Position</th><th>Location</th><th>Pay</th><th>Skills match</th><th>Posted</th><th className="right"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.posting_id} className="clickable" onClick={() => setOpen(p)}>
                  <td>
                    <div className="cell-title">{p.job_title}</div>
                    <div className="cell-sub">{p.company_name} · {p.platform_name}</div>
                  </td>
                  <td>
                    <div className="nowrap">{p.location ?? '—'}</div>
                    <div className="cell-sub">{p.work_arrangement}</div>
                  </td>
                  <td className="nowrap num">{formatSalary(p.salary_min, p.salary_max, p.salary_unit)}</td>
                  <td style={{ minWidth: 130 }}>
                    {p.match == null ? <span className="subtle">—</span> : (
                      <div className="row">
                        <div className="meter" style={{ flex: 1, maxWidth: 80 }}><span style={{ width: `${p.match * 100}%` }} /></div>
                        <span className="small num">{Math.round(p.match * 100)}%</span>
                      </div>
                    )}
                  </td>
                  <td className="nowrap muted">{formatDate(p.date_posted)}</td>
                  <td className="right" onClick={(e) => e.stopPropagation()}>
                    {p.application_id ? (
                      <Link className="btn btn-sm" to={`/applications/${p.application_id}`}>View</Link>
                    ) : (
                      <button className="btn btn-sm btn-primary" disabled={busy === p.posting_id || search?.search_status !== 'Active'} onClick={() => track(p)}
                        title={search?.search_status !== 'Active' ? 'Switch to an active co-op search to track postings' : undefined}>
                        Track
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={!!open}
        onClose={() => setOpen(null)}
        wide
        title={open ? `${open.job_title}` : ''}
        footer={open && <>
          <a className="btn" href={open.posting_url} target="_blank" rel="noreferrer" style={{ marginRight: 'auto' }}><IconExternal /> Original posting</a>
          {open.application_id
            ? <Link className="btn btn-primary" to={`/applications/${open.application_id}`}>View application</Link>
            : <button className="btn btn-primary" disabled={busy === open.posting_id || search?.search_status !== 'Active'} onClick={() => track(open)}>Track this posting</button>}
        </>}
      >
        {open && (
          <div className="stack">
            <div className="muted">{open.company_name} · {open.industry}</div>
            <div className="facts">
              <div className="fact"><div className="k">Pay</div><div className="v">{formatSalary(open.salary_min, open.salary_max, open.salary_unit)}</div></div>
              <div className="fact"><div className="k">Location</div><div className="v">{open.location ?? '—'}</div></div>
              <div className="fact"><div className="k">Arrangement</div><div className="v">{open.work_arrangement}</div></div>
              <div className="fact"><div className="k">Cycle</div><div className="v">{open.coop_type} · {open.job_duration}</div></div>
              <div className="fact"><div className="k">Found on</div><div className="v">{open.platform_name}</div></div>
              <div className="fact"><div className="k">Posted</div><div className="v">{formatDate(open.date_posted, { year: true })}</div></div>
            </div>
            <div className="skill-list">
              {open.skills.map((s) => (
                <span key={s.skill_id} className={`tag ${data?.mine.has(s.skill_id) ? 'match' : ''}`}>
                  {s.skill_name}{s.requirement_type === 'Preferred' ? ' (preferred)' : ''}
                </span>
              ))}
            </div>
            <p className="prose">{open.job_description}</p>
            {open.qualification && <><h3>Qualifications</h3><p className="prose">{open.qualification}</p></>}
          </div>
        )}
      </Modal>
    </>
  )
}
