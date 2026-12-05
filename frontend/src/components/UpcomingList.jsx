import { Link } from 'react-router-dom'
import { formatTime, relativeDay, todayISO } from '../lib/format.js'
import { IconCode, IconFlag, IconGift, IconMail, IconPhone, IconUsers } from './Icons.jsx'
import { DateChip } from './ui.jsx'

function kindIcon(item) {
  if (item.kind === 'offer') return <IconGift />
  if (item.kind === 'interview') return item.title.startsWith('Phone') ? <IconPhone /> : <IconUsers />
  if (item.title === 'Online Assessment') return <IconCode />
  if (item.title === 'Follow-up') return <IconMail />
  return <IconFlag />
}

/** Interviews, assessments, follow-ups and offer deadlines, soonest first. */
export default function UpcomingList({ items, compact }) {
  const today = todayISO()
  return (
    <ul className="list">
      {items.map((it) => (
        <li key={`${it.kind}-${it.id}`} className="list-item">
          <DateChip date={it.date} today={today} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row" style={{ gap: 6 }}>
              <strong>{it.title}</strong>
              {it.overdue && <span className="tag danger">Overdue</span>}
              {it.kind === 'offer' && !it.overdue && <span className="tag warn">Decide {relativeDay(it.date, today)}</span>}
            </div>
            <div className="muted small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <Link to={`/applications/${it.application_id}`}>{it.company_name}</Link> · {it.job_title}
            </div>
            {!compact && it.notes && <div className="subtle small" style={{ marginTop: 2 }}>{it.notes}</div>}
          </div>
          <div className="small muted nowrap" style={{ textAlign: 'right' }}>
            <div>{relativeDay(it.date, today)}</div>
            {it.time && it.time !== '00:00:00' && <div className="subtle">{formatTime(it.time)}</div>}
          </div>
          {!compact && <div className="kind-icon" aria-hidden="true">{kindIcon(it)}</div>}
        </li>
      ))}
    </ul>
  )
}
