import { useState } from 'react'
import { api } from '../api/client.js'
import UpcomingList from '../components/UpcomingList.jsx'
import { EmptyState, ErrorBanner, PageHeader, Skeleton } from '../components/ui.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { addDays, plural, todayISO } from '../lib/format.js'
import { useApi } from '../lib/useApi.js'

const RANGES = [7, 14, 30, 60]
const KINDS = [
  ['all', 'Everything'],
  ['interview', 'Interviews'],
  ['event', 'Assessments and follow-ups'],
  ['offer', 'Offer deadlines'],
]

export default function Upcoming() {
  const { searchId, version } = useSession()
  const [days, setDays] = useState(30)
  const [kind, setKind] = useState('all')
  const { data, error, loading, reload } = useApi(
    () => (searchId ? api.getUpcoming(searchId, days) : []), [searchId, days, version],
  )

  const today = todayISO()
  const weekEnd = addDays(today, 7)
  const items = (data ?? []).filter((i) => kind === 'all' || i.kind === kind)
  const groups = [
    ['Overdue', items.filter((i) => i.date < today)],
    ['Today', items.filter((i) => i.date === today)],
    ['Next 7 days', items.filter((i) => i.date > today && i.date <= weekEnd)],
    ['Later', items.filter((i) => i.date > weekEnd)],
  ].filter(([, list]) => list.length)

  return (
    <>
      <PageHeader title="Upcoming" subtitle="Interviews, online assessments, follow-ups and offer deadlines" />
      <div className="filters">
        <div className="segmented" role="group" aria-label="Time range">
          {RANGES.map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>Next {d} days</button>)}
        </div>
        <select className="select" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Show">
          {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {data && <span className="muted small">{plural(items.length, 'item')}</span>}
      </div>
      <ErrorBanner error={error} onRetry={reload} />
      {!data ? (
        <div className="card card-pad stack">{[0, 1, 2].map((i) => <Skeleton key={i} height={44} />)}</div>
      ) : groups.length === 0 ? (
        <div className="card"><EmptyState title="Nothing coming up">No interviews, assessments or deadlines in the next {days} days.</EmptyState></div>
      ) : (
        <div className={`stack ${loading ? 'is-refreshing' : ''}`}>
          {groups.map(([label, list]) => (
            <section key={label} className="card">
              <div className="card-header"><h2>{label}</h2><span className="small muted">{list.length}</span></div>
              <div className="card-body"><UpcomingList items={list} /></div>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
