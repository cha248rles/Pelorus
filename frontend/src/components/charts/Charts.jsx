// Hand-built charts (no chart library). Each one has a hover/focus tooltip,
// a legend or direct labels so color is never the only cue, and a
// "Show as table" view with the same numbers.

import { useState } from 'react'
import { STATUSES } from '../../lib/constants.js'
import { formatDate, pct } from '../../lib/format.js'
import { statusClass } from '../ui.jsx'

function useTooltip() {
  const [tip, setTip] = useState(null)
  const show = (e, content) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX ?? r.left + r.width / 2
    const y = e.clientY ?? r.top
    setTip({ x, y, content })
  }
  const hide = () => setTip(null)
  const node = tip && (
    <div className="chart-tooltip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 200), top: tip.y + 14 }}>
      {tip.content}
    </div>
  )
  return { show, hide, node }
}

function TipBody({ value, label, cls }) {
  return (
    <div className={cls}>
      <div className="tt-value">{value}</div>
      <div className="tt-label"><span className="tt-key" />{label}</div>
    </div>
  )
}

/** One whole split into its parts: where every application currently stands. */
export function StatusSegmentedBar({ byStatus, total }) {
  const tt = useTooltip()
  const parts = STATUSES.map((s) => ({ status: s, n: byStatus[s] ?? 0 })).filter((p) => p.n > 0)
  return (
    <div>
      <div className="segbar" role="img" aria-label={parts.map((p) => `${p.status}: ${p.n}`).join(', ')}>
        {parts.map((p) => {
          const share = p.n / total
          const tip = (e) => tt.show(e, <TipBody cls={statusClass(p.status)} value={`${p.n} · ${pct(share)}`} label={p.status} />)
          return (
            <div
              key={p.status}
              className={`segbar-part ${statusClass(p.status)}`}
              style={{ flex: `${p.n} 1 0` }}
              tabIndex={0}
              aria-label={`${p.status}: ${p.n} (${pct(share)})`}
              onPointerMove={tip}
              onFocus={tip}
              onPointerLeave={tt.hide}
              onBlur={tt.hide}
            >
              {/* Print the share only when the block is wide enough to hold it. */}
              {share >= 0.07 ? pct(share) : ''}
            </div>
          )
        })}
      </div>
      <div className="legend">
        {STATUSES.map((s) => (
          <span key={s} className={`legend-item ${statusClass(s)}`}>
            <span className="legend-swatch" />
            {s} <strong>{byStatus[s] ?? 0}</strong>
          </span>
        ))}
      </div>
      {tt.node}
    </div>
  )
}

/** How far applications got: each stage counts every application that ever reached it. */
export function FunnelChart({ reached, total }) {
  const tt = useTooltip()
  const stages = ['Applied', 'Online Assessment', 'Interviewing', 'Offer']
  const max = Math.max(total, 1)
  return (
    <div>
      <div className="funnel">
        {stages.map((s) => {
          const n = reached[s] ?? 0
          const tip = (e) => tt.show(e, <TipBody cls={statusClass(s)} value={`${n} of ${total} (${pct(n / max)})`} label={`Reached ${s}`} />)
          return (
            <div
              key={s}
              className={`funnel-row ${statusClass(s)}`}
              tabIndex={0}
              aria-label={`${s}: ${n} of ${total}`}
              onPointerMove={tip}
              onFocus={tip}
              onPointerLeave={tt.hide}
              onBlur={tt.hide}
            >
              <span className="status"><span className="status-dot" />{s}</span>
              <div className="funnel-track">
                <div className="funnel-bar" style={{ width: `${(n / max) * 100}%` }} />
              </div>
              <span className="funnel-val">{n}<span className="sub">{pct(n / max)}</span></span>
            </div>
          )
        })}
      </div>
      {tt.node}
    </div>
  )
}

function niceMax(v) {
  if (v <= 4) return 4
  const step = v <= 10 ? 2 : v <= 20 ? 5 : 10
  return Math.ceil(v / step) * step
}

/** Applications sent per week, as columns. */
export function WeeklyColumns({ weekly }) {
  const tt = useTooltip()
  const W = 640, H = 200, padL = 28, padB = 24, padT = 14
  const innerW = W - padL
  const innerH = H - padB - padT
  const max = niceMax(Math.max(1, ...weekly.map((w) => w.count)))
  const ticks = [0, max / 2, max]
  const slot = innerW / Math.max(weekly.length, 1)
  const barW = Math.min(24, slot * 0.6)
  const y = (v) => padT + innerH - (v / max) * innerH
  const labelEvery = Math.ceil(weekly.length / 8)
  const peak = weekly.reduce((m, w, i) => (w.count > (weekly[m]?.count ?? -1) ? i : m), 0)

  return (
    <div>
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Applications sent per week">
        {ticks.map((t) => (
          <g key={t}>
            <line className={t === 0 ? 'axis-line' : 'grid-line'} x1={padL} x2={W} y1={y(t)} y2={y(t)} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        {weekly.map((w, i) => {
          const cx = padL + slot * i + slot / 2
          const h = y(0) - y(w.count)
          const r = Math.min(4, h)
          const x0 = cx - barW / 2
          const tip = (e) => tt.show(e, <TipBody value={`${w.count} sent`} label={`Week of ${formatDate(w.week_start)}`} />)
          return (
            <g key={w.week_start}>
              <rect
                className="hit" x={padL + slot * i} y={padT} width={slot} height={innerH}
                tabIndex={0} aria-label={`Week of ${formatDate(w.week_start)}: ${w.count}`}
                onPointerMove={tip} onFocus={tip} onPointerLeave={tt.hide} onBlur={tt.hide}
              />
              {w.count > 0 && (
                // Rounded at the top (the data end), square on the baseline.
                <path
                  className={`bar ${i === weekly.length - 1 ? 'current' : ''}`}
                  pointerEvents="none"
                  d={`M${x0},${y(0)} V${y(w.count) + r} Q${x0},${y(w.count)} ${x0 + r},${y(w.count)} H${x0 + barW - r} Q${x0 + barW},${y(w.count)} ${x0 + barW},${y(w.count) + r} V${y(0)} Z`}
                />
              )}
              {i === peak && w.count > 0 && (
                <text className="bar-label" x={cx} y={y(w.count) - 5} textAnchor="middle">{w.count}</text>
              )}
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 6} textAnchor="middle">{formatDate(w.week_start, { year: false })}</text>
              )}
            </g>
          )
        })}
      </svg>
      <details className="table-view">
        <summary>Show as table</summary>
        <table>
          <thead><tr><th>Week of</th><th>Applications</th></tr></thead>
          <tbody>
            {weekly.map((w) => <tr key={w.week_start}><td>{formatDate(w.week_start)}</td><td>{w.count}</td></tr>)}
          </tbody>
        </table>
      </details>
      {tt.node}
    </div>
  )
}
