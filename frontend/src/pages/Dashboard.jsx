import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { FunnelChart, StatusSegmentedBar, WeeklyColumns } from '../components/charts/Charts.jsx'
import { IconPlus } from '../components/Icons.jsx'
import UpcomingList from '../components/UpcomingList.jsx'
import { EmptyState, ErrorBanner, PageHeader, Skeleton, StatusBadge } from '../components/ui.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { formatDate, formatDateTime, pct } from '../lib/format.js'
import { useApi } from '../lib/useApi.js'

function Tile({ label, value, foot, hero }) {
  return (
    <div className={`card tile ${hero ? 'hero' : ''}`}>
      <div className="tile-label">{label}</div>
      <div className="tile-value">{value}</div>
      {foot && <div className="tile-foot">{foot}</div>}
    </div>
  )
}

export default function Dashboard() {
  const { searchId, search, user, version } = useSession()
  const { data, error, loading, reload } = useApi(async () => {
    if (!searchId) return null
    const [stats, upcoming, activity] = await Promise.all([
      api.getStats(searchId), api.getUpcoming(searchId, 21), api.getActivity(searchId, 8),
    ])
    return { stats, upcoming, activity }
  }, [searchId, version])

  const greeting = user ? `Hi, ${user.first_name}` : 'Dashboard'
  const subtitle = search
    ? `Co-op #${search.coop_number} search · started ${formatDate(search.search_start_date)}${search.search_end_date ? ` · ended ${formatDate(search.search_end_date)}` : ''}`
    : ' '

  if (!data) {
    return (
      <>
        <PageHeader title={greeting} subtitle={subtitle} />
        <ErrorBanner error={error} onRetry={reload} />
        {loading && (
          <div className="tiles">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="card tile"><Skeleton width="60%" /><Skeleton height={30} style={{ marginTop: 10 }} /></div>)}</div>
        )}
      </>
    )
  }

  const { stats, upcoming, activity } = data
  const s = stats

  return (
    <div className={loading ? 'is-refreshing' : ''}>
      <PageHeader
        title={greeting}
        subtitle={subtitle}
        actions={<Link className="btn btn-primary" to="/applications?new=1"><IconPlus /> Add application</Link>}
      />
      <ErrorBanner error={error} onRetry={reload} />

      {s.total === 0 ? (
        <div className="card">
          <EmptyState
            title="No applications in this search yet"
            action={<Link className="btn btn-primary" to="/applications?new=1">Add your first application</Link>}
          >
            Track an application and your response rates and upcoming interviews will show up here.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="tiles">
            <Tile hero label="Applications" value={s.total} foot={`${s.by_status.Applied} waiting to hear back`} />
            <Tile label="Response rate" value={pct(s.response_rate)} foot={`${s.responded} heard back${s.avg_days_to_response != null ? ` · ~${Math.round(s.avg_days_to_response)} days` : ''}`} />
            <Tile label="Interview rate" value={pct(s.interview_rate)} foot={`${s.interviewed} reached an interview`} />
            <Tile label="Interview → offer" value={pct(s.interview_to_offer_rate)} foot={`${s.offers} ${s.offers === 1 ? 'offer' : 'offers'}`} />
            <Tile label="Rejection rate" value={pct(s.rejection_rate)} foot={`${s.by_status.Rejected} rejected`} />
          </div>

          <div className="grid grid-dash">
            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2>Where your applications stand</h2>
                    <div className="sub">Current status of all {s.total} applications</div>
                  </div>
                  <Link className="btn btn-sm" to="/applications?view=board">Open board</Link>
                </div>
                <div className="card-body"><StatusSegmentedBar byStatus={s.by_status} total={s.total} /></div>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2>How far applications get</h2>
                    <div className="sub">Applications that ever reached each stage</div>
                  </div>
                </div>
                <div className="card-body"><FunnelChart reached={s.reached} total={s.total} /></div>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2>Applications per week</h2>
                    <div className="sub">Weeks start on Monday</div>
                  </div>
                </div>
                <div className="card-body"><WeeklyColumns weekly={s.weekly} /></div>
              </section>
            </div>

            <div className="stack">
              <section className="card">
                <div className="card-header">
                  <h2>Coming up</h2>
                  <Link className="small" to="/upcoming">See all</Link>
                </div>
                <div className="card-body">
                  {upcoming.length ? (
                    <UpcomingList items={upcoming.slice(0, 7)} compact />
                  ) : (
                    <p className="muted">Nothing scheduled in the next three weeks.</p>
                  )}
                </div>
              </section>

              <section className="card">
                <div className="card-header"><h2>Recent activity</h2></div>
                <div className="card-body">
                  <ul className="list">
                    {activity.map((h) => (
                      <li key={h.history_id} className="list-item">
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            <Link to={`/applications/${h.application_id}`}><strong>{h.company_name}</strong></Link>
                            <span className="muted"> · {h.job_title}</span>
                          </div>
                          <div className="row small muted" style={{ marginTop: 2 }}>
                            {h.old_status ? <>{h.old_status} →</> : 'Applied'}
                            {h.old_status && <StatusBadge status={h.new_status} />}
                          </div>
                        </div>
                        <div className="small subtle nowrap">{formatDateTime(h.change_time).split(' · ')[0]}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
