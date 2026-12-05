// Formatting and date helpers. Dates travel as ISO strings:
// DATE columns as "YYYY-MM-DD", DATETIME as "YYYY-MM-DDTHH:MM:SS", TIME as "HH:MM:SS".

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Today as YYYY-MM-DD in local time. */
export function todayISO() {
  return toISODate(new Date())
}

export function toISODate(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Parse "YYYY-MM-DD" (or a datetime) as a local date, ignoring time zones. */
export function parseDate(s) {
  if (!s) return null
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso, n) {
  const d = parseDate(iso)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000)
}

export function formatDate(s, { year } = {}) {
  const d = parseDate(s)
  if (!d) return '—'
  const showYear = year ?? d.getFullYear() !== new Date().getFullYear()
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${showYear ? `, ${d.getFullYear()}` : ''}`
}

export function formatTime(t) {
  if (!t) return ''
  const hhmm = t.includes('T') ? t.split('T')[1] : t
  let [h, m] = hhmm.split(':').map(Number)
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12 || 12
  return `${h}:${String(m).padStart(2, '0')} ${ampm}`
}

export function formatDateTime(s) {
  if (!s) return '—'
  return `${formatDate(s)} · ${formatTime(s)}`
}

/** "today", "tomorrow", "in 5 days", "3 days ago". */
export function relativeDay(iso, today = todayISO()) {
  const n = daysBetween(today, iso)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  if (n > 0) return `in ${n} days`
  return `${-n} days ago`
}

const UNIT_SUFFIX = { hourly: '/hr', monthly: '/mo', yearly: '/yr' }

function money(n) {
  const v = Number(n)
  if (v >= 10000) return `$${Math.round(v / 1000)}K`
  if (Number.isInteger(v)) return `$${v.toLocaleString()}`
  return `$${v.toFixed(2)}`
}

export function formatSalary(min, max, unit) {
  if (min == null && max == null) return '—'
  // Postings imported by the ETL pipeline without pay info are stored as 0 / 'unspecified'.
  if (unit === 'unspecified' || (Number(min) === 0 && Number(max) === 0)) return 'Not listed'
  const suffix = UNIT_SUFFIX[unit] ?? ''
  if (min == null || Number(min) === Number(max)) return `${money(max ?? min)}${suffix}`
  return `${money(min)}–${money(max)}${suffix}`
}

/** Rough hourly equivalent so salaries in different units can be compared and filtered. */
export function hourlyEquivalent(amount, unit) {
  const v = Number(amount)
  if (unit === 'monthly') return v / 173
  if (unit === 'yearly') return v / 2080
  return v
}

export function pct(n, digits = 0) {
  if (n == null || Number.isNaN(n)) return '—'
  return `${(n * 100).toFixed(digits)}%`
}

export function plural(n, word, pluralWord = `${word}s`) {
  return `${n} ${n === 1 ? word : pluralWord}`
}
