import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client.js'
import AddApplicationModal from '../components/AddApplicationModal.jsx'
import {
  IconBoard, IconChevronDown, IconChevronUp, IconFilter, IconPlus, IconSearch, IconSort, IconTable, IconX,
} from '../components/Icons.jsx'
import {
  EmptyState, ErrorBanner, Field, PageHeader, Select, Skeleton, StatusSelect, statusClass,
} from '../components/ui.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { STATUSES, WORK_ARRANGEMENTS } from '../lib/constants.js'
import { formatDate, formatSalary, hourlyEquivalent, plural, relativeDay } from '../lib/format.js'
import { useApi } from '../lib/useApi.js'

// Filters live in the URL so a filtered view can be bookmarked or shared.
const FILTER_KEYS = ['q', 'status', 'location', 'platform_id', 'work_arrangement', 'min_hourly', 'date_from', 'date_to']

const COLUMNS = [
  { key: 'company_name', label: 'Company' },
  { key: 'job_title', label: 'Position' },
  { key: 'application_status', label: 'Status' },
  { key: 'location', label: 'Location' },
  { key: 'salary', label: 'Pay', get: (r) => hourlyEquivalent(r.salary_max, r.salary_unit) },
  { key: 'application_date', label: 'Applied' },
  { key: 'last_updated', label: 'Last update' },
]

function sortRows(rows, { key, dir }) {
  const col = COLUMNS.find((c) => c.key === key)
  const get = col?.get ?? ((r) => r[key])
  const statusOrder = (s) => STATUSES.indexOf(s)
  return [...rows].sort((a, b) => {
    let x = get(a), y = get(b)
    if (key === 'application_status') { x = statusOrder(x); y = statusOrder(y) }
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''))
    return dir === 'asc' ? c : -c
  })
}

export default function Applications() {
  const { searchId, version } = useSession()
  const toast = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [sort, setSort] = useState({ key: 'application_date', dir: 'desc' })
  const [showMore, setShowMore] = useState(() => FILTER_KEYS.slice(2).some((k) => params.get(k)))
  const view = params.get('view') === 'board' ? 'board' : 'table'
  const adding = params.get('new') === '1'

  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? '']))
  const selectedStatuses = filters.status ? filters.status.split(',') : []
  const activeFilterCount = FILTER_KEYS.filter((k) => filters[k]).length

  const setParam = (k, v) => {
    const next = new URLSearchParams(params)
    if (v === '' || v == null) next.delete(k)
    else next.set(k, v)
    setParams(next, { replace: true })
  }
  const clearFilters = () => {
    const next = new URLSearchParams()
    if (view === 'board') next.set('view', 'board')
    setParams(next, { replace: true })
  }
  const toggleStatus = (s) => {
    const set = new Set(selectedStatuses)
    if (set.has(s)) set.delete(s)
    else set.add(s)
    setParam('status', STATUSES.filter((x) => set.has(x)).join(','))
  }

  const filterKey = FILTER_KEYS.map((k) => filters[k]).join('|')
  const { data: rows, error, loading, reload } = useApi(
    () => (searchId ? api.listApplications({ search_id: searchId, ...filters }) : []),
    [searchId, filterKey, version],
  )
  const { data: platforms } = useApi(() => api.listPlatforms(), [])

  const sorted = useMemo(() => (rows ? sortRows(rows, sort) : []), [rows, sort])

  async function changeStatus(row, status) {
    try {
      await api.updateApplication(row.application_id, { application_status: status })
      toast.success(`${row.company_name}: moved to ${status}`)
      reload()
    } catch (e) {
      toast.error(e)
    }
  }

  const onSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key.includes('date') || key === 'last_updated' || key === 'salary' ? 'desc' : 'asc' }))

  return (
    <>
      <PageHeader
        title="Applications"
        subtitle={rows ? `${plural(rows.length, 'application')}${activeFilterCount ? ' match your filters' : ' in this search'}` : ' '}
        actions={<>
          <div className="segmented" role="group" aria-label="View">
            <button aria-pressed={view === 'table'} onClick={() => setParam('view', '')}><IconTable /> Table</button>
            <button aria-pressed={view === 'board'} onClick={() => setParam('view', 'board')}><IconBoard /> Board</button>
          </div>
          <button className="btn btn-primary" onClick={() => setParam('new', '1')}><IconPlus /> Add application</button>
        </>}
      />

      <div className="filters">
        <div className="search-input">
          <IconSearch />
          <input
            className="input" type="search" placeholder="Search company or position"
            aria-label="Search company or position"
            value={filters.q} onChange={(e) => setParam('q', e.target.value)}
          />
        </div>
        {STATUSES.map((s) => (
          <button key={s} className={`chip ${statusClass(s)}`} aria-pressed={selectedStatuses.includes(s)} onClick={() => toggleStatus(s)}>
            <span className="status-dot" aria-hidden="true" /> {s}
          </button>
        ))}
        <button className="btn btn-ghost btn-sm" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore}>
          <IconFilter /> More filters {showMore ? <IconChevronUp /> : <IconChevronDown />}
        </button>
        {activeFilterCount > 0 && (
          <button className="btn btn-ghost btn-sm" onClick={clearFilters}><IconX /> Clear ({activeFilterCount})</button>
        )}
      </div>

      {showMore && (
        <div className="card filter-panel">
          <Field label="Location">
            <input className="input" value={filters.location} onChange={(e) => setParam('location', e.target.value)} placeholder="e.g. Boston" />
          </Field>
          <Field label="Found on">
            <Select value={filters.platform_id} onChange={(e) => setParam('platform_id', e.target.value)} placeholder="Any platform"
              options={(platforms ?? []).map((p) => [p.platform_id, p.platform_name])} />
          </Field>
          <Field label="Work arrangement">
            <Select value={filters.work_arrangement} onChange={(e) => setParam('work_arrangement', e.target.value)} placeholder="Any" options={WORK_ARRANGEMENTS} />
          </Field>
          <Field label="Pays at least ($/hr)">
            <input className="input" type="number" min="0" value={filters.min_hourly} onChange={(e) => setParam('min_hourly', e.target.value)} placeholder="e.g. 25" />
          </Field>
          <Field label="Applied from">
            <input className="input" type="date" value={filters.date_from} onChange={(e) => setParam('date_from', e.target.value)} />
          </Field>
          <Field label="Applied to">
            <input className="input" type="date" value={filters.date_to} onChange={(e) => setParam('date_to', e.target.value)} />
          </Field>
        </div>
      )}

      <ErrorBanner error={error} onRetry={reload} />

      {!rows ? (
        <div className="card card-pad stack">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={22} />)}</div>
      ) : rows.length === 0 ? (
        <div className="card">
          {activeFilterCount ? (
            <EmptyState title="No applications match" action={<button className="btn" onClick={clearFilters}>Clear filters</button>}>
              Try removing a filter or two.
            </EmptyState>
          ) : (
            <EmptyState title="No applications yet" action={<button className="btn btn-primary" onClick={() => setParam('new', '1')}>Add application</button>}>
              Add the first application for this co-op search.
            </EmptyState>
          )}
        </div>
      ) : view === 'table' ? (
        <div className={`card table-wrap ${loading ? 'is-refreshing' : ''}`}>
          <table className="table">
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c.key} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button onClick={() => onSort(c.key)}>
                      {c.label}
                      {sort.key === c.key ? (sort.dir === 'asc' ? <IconChevronUp /> : <IconChevronDown />) : <IconSort style={{ opacity: 0.35 }} />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.application_id} className="clickable" onClick={() => navigate(`/applications/${r.application_id}`)}>
                  <td>
                    <div className="cell-title">{r.company_name}</div>
                    <div className="cell-sub">{r.platform_name}</div>
                  </td>
                  <td>
                    <Link to={`/applications/${r.application_id}`} onClick={(e) => e.stopPropagation()} className="cell-title" style={{ color: 'inherit' }}>{r.job_title}</Link>
                    <div className="cell-sub">{r.employment_type} · {r.work_arrangement}</div>
                  </td>
                  <td><StatusSelect value={r.application_status} onChange={(s) => changeStatus(r, s)} label={`Status for ${r.company_name}`} /></td>
                  <td className="nowrap">{r.location ?? '—'}</td>
                  <td className="nowrap num">{formatSalary(r.salary_min, r.salary_max, r.salary_unit)}</td>
                  <td className="nowrap num">{formatDate(r.application_date)}</td>
                  <td className="nowrap muted">{relativeDay(r.last_updated.slice(0, 10))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Board rows={sorted} onMove={changeStatus} onOpen={(id) => navigate(`/applications/${id}`)} refreshing={loading} />
      )}

      <AddApplicationModal
        open={adding}
        onClose={() => setParam('new', '')}
        onCreated={(a) => {
          setParam('new', '')
          toast.success(`Added ${a.company_name} · ${a.job_title}`)
          reload()
        }}
      />
    </>
  )
}

/** Kanban view: drag a card to another column to change its status. */
function Board({ rows, onMove, onOpen, refreshing }) {
  const [dragId, setDragId] = useState(null)
  const [over, setOver] = useState(null)
  return (
    <div className={`board ${refreshing ? 'is-refreshing' : ''}`}>
      {STATUSES.map((s) => {
        const items = rows.filter((r) => r.application_status === s)
        return (
          <section
            key={s}
            className={`board-col ${over === s ? 'drop' : ''}`}
            aria-label={`${s} column`}
            onDragOver={(e) => { e.preventDefault(); setOver(s) }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) }}
            onDrop={(e) => {
              e.preventDefault()
              setOver(null)
              const row = rows.find((r) => r.application_id === dragId)
              if (row && row.application_status !== s) onMove(row, s)
            }}
          >
            <div className={`board-col-head ${statusClass(s)}`}>
              <span className="status-dot" aria-hidden="true" /> {s}
              <span className="count">{items.length}</span>
            </div>
            {items.map((r) => (
              <article
                key={r.application_id}
                className={`board-card ${dragId === r.application_id ? 'dragging' : ''}`}
                draggable
                tabIndex={0}
                onDragStart={(e) => { setDragId(r.application_id); e.dataTransfer.effectAllowed = 'move' }}
                onDragEnd={() => setDragId(null)}
                onClick={() => onOpen(r.application_id)}
                onKeyDown={(e) => { if (e.key === 'Enter') onOpen(r.application_id) }}
              >
                <div className="company">{r.company_name}</div>
                <div className="title">{r.job_title}</div>
                <div className="meta">
                  <span>{formatDate(r.application_date)}</span>
                  <span>{formatSalary(r.salary_min, r.salary_max, r.salary_unit)}</span>
                  <span>{r.location}</span>
                </div>
              </article>
            ))}
          </section>
        )
      })}
    </div>
  )
}
