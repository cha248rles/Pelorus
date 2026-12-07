// An in-browser stand-in for the FastAPI backend. It answers the same routes
// (see frontend/API.md) from tables that mirror the MySQL schema, and saves
// them to localStorage so changes survive a page reload.
//
// The joins and aggregates here describe what each endpoint's SQL query
// should return once the real backend exists.

import { buildSeed } from './seed.js'
import { STATUSES } from '../../lib/constants.js'
import { addDays, hourlyEquivalent, parseDate, toISODate, todayISO } from '../../lib/format.js'

const STORAGE_KEY = 'pelorus:mock-db:v1'

let db = load()

function load() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) return JSON.parse(saved)
  } catch {
    // Corrupt or unavailable storage: fall through to fresh sample data.
  }
  const fresh = buildSeed(todayISO())
  persist(fresh)
  return fresh
}

function persist(data = db) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Storage full or blocked; keep working in memory.
  }
}

export function resetMockDatabase() {
  db = buildSeed(todayISO())
  persist()
}

// ---- helpers --------------------------------------------------------------

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const notFound = (what) => { throw new ApiError(404, `${what} not found`) }
const badRequest = (msg) => { throw new ApiError(422, msg) }

const nextId = (table, key) => db[table].reduce((m, r) => Math.max(m, r[key]), 0) + 1
const nowDateTime = () => {
  const d = new Date()
  return `${toISODate(d)}T${d.toTimeString().slice(0, 8)}`
}

function requireFields(body, fields) {
  const missing = fields.filter((f) => body[f] === undefined || body[f] === null || body[f] === '')
  if (missing.length) badRequest(`Missing required field(s): ${missing.join(', ')}`)
}

function pickFields(body, fields) {
  const out = {}
  for (const f of fields) if (body[f] !== undefined) out[f] = body[f] === '' ? null : body[f]
  return out
}

const company = (id) => db.Company.find((c) => c.company_id === id)
const platform = (id) => db.Platform.find((p) => p.platform_id === id)
const posting = (id) => db['Job Posting'].find((p) => p.posting_id === id)
const application = (id) => db.Applications.find((a) => a.application_id === id)

function postingSkills(postingId) {
  return db['Job Skills']
    .filter((js) => js.posting_id === postingId)
    .map((js) => ({ ...db.Skills.find((s) => s.skill_id === js.skill_id), ...js }))
}

/** Job Posting JOIN Company JOIN Platform */
function postingRow(p) {
  const c = company(p.company_id)
  const pl = platform(p.platform_id)
  return {
    ...p,
    company_name: c?.company_name,
    industry: c?.industry,
    company_website: c?.company_website,
    platform_name: pl?.platform_name,
  }
}

/** Applications JOIN Job Posting JOIN Company JOIN Platform, plus last status change. */
function applicationRow(a) {
  const p = postingRow(posting(a.posting_id))
  const history = db['Status History'].filter((h) => h.application_id === a.application_id)
  const last = history.reduce((m, h) => (h.change_time > m ? h.change_time : m), `${a.application_date}T00:00:00`)
  return {
    application_id: a.application_id,
    search_id: a.search_id,
    posting_id: a.posting_id,
    application_date: a.application_date,
    application_status: a.application_status,
    last_updated: last,
    job_title: p.job_title,
    location: p.location,
    salary_min: p.salary_min,
    salary_max: p.salary_max,
    salary_unit: p.salary_unit,
    employment_type: p.employment_type,
    work_arrangement: p.work_arrangement,
    coop_type: p.coop_type,
    posting_url: p.posting_url,
    company_id: p.company_id,
    company_name: p.company_name,
    industry: p.industry,
    platform_id: p.platform_id,
    platform_name: p.platform_name,
  }
}

function userSearchIds(userId) {
  return db['Coop Search'].filter((s) => s.user_id === userId).map((s) => s.search_id)
}

/** Every status an application has ever had (from Status History), so funnels count past stages. */
function reachedStatuses(appId) {
  return new Set(db['Status History'].filter((h) => h.application_id === appId).map((h) => h.new_status))
}

// ---- route table ----------------------------------------------------------

const routes = []
const route = (method, pattern, handler) => {
  const keys = []
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '(\\d+)')) + '$')
  routes.push({ method, re, keys, handler })
}

// The signed-in account ---------------------------------------------------
// In sample-data mode the "token" is just the demo account's email (see lib/demoAuth.js).
const findByEmail = (email) => db.User.find((u) => u.email.toLowerCase() === String(email).toLowerCase())

route('GET', '/me', (_, __, ___, email) => findByEmail(email) ?? notFound('Profile'))

route('POST', '/me', (_, body, __, email) => {
  if (findByEmail(email)) throw new ApiError(409, 'This account already has a profile')
  requireFields(body, ['first_name', 'last_name'])
  const u = {
    user_id: nextId('User', 'user_id'),
    email: String(email).toLowerCase(),
    ...pickFields(body, ['first_name', 'last_name', 'major', 'graduation_year', 'degree_level', 'school']),
  }
  db.User.push(u)
  return u
})

route('DELETE', '/me', (_, __, ___, email) => {
  const u = findByEmail(email) ?? notFound('Profile')
  const searchIds = new Set(db['Coop Search'].filter((s) => s.user_id === u.user_id).map((s) => s.search_id))
  const appIds = new Set(db.Applications.filter((a) => searchIds.has(a.search_id)).map((a) => a.application_id))
  for (const t of ['Interviews', 'Status History', 'Application_Events', 'Offers']) {
    db[t] = db[t].filter((r) => !appIds.has(r.application_id))
  }
  db.Applications = db.Applications.filter((a) => !appIds.has(a.application_id))
  db['Coop Search'] = db['Coop Search'].filter((s) => s.user_id !== u.user_id)
  db['User Skills'] = db['User Skills'].filter((s) => s.user_id !== u.user_id)
  db.User = db.User.filter((x) => x.user_id !== u.user_id)
  return { ok: true }
})

// Users ------------------------------------------------------------------
route('GET', '/users/:id', ({ id }) => db.User.find((u) => u.user_id === id) ?? notFound('User'))

route('PATCH', '/users/:id', ({ id }, body) => {
  const u = db.User.find((x) => x.user_id === id) ?? notFound('User')
  // The email comes from the sign-in account, so it can't be changed here.
  const changes = pickFields(body, ['first_name', 'last_name', 'major', 'graduation_year', 'degree_level', 'school'])
  Object.assign(u, changes)
  return u
})

// Co-op searches -----------------------------------------------------------
route('GET', '/users/:id/searches', ({ id }) =>
  db['Coop Search']
    .filter((s) => s.user_id === id)
    .map((s) => ({ ...s, application_count: db.Applications.filter((a) => a.search_id === s.search_id).length }))
    .sort((a, b) => b.coop_number - a.coop_number))

route('POST', '/users/:id/searches', ({ id }, body) => {
  requireFields(body, ['coop_number', 'search_type', 'search_start_date', 'search_status'])
  const s = {
    search_id: nextId('Coop Search', 'search_id'),
    user_id: id,
    coop_number: Number(body.coop_number),
    search_type: body.search_type,
    search_start_date: body.search_start_date,
    search_status: body.search_status,
    search_end_date: body.search_end_date || null,
  }
  checkSearchDates(s)
  db['Coop Search'].push(s)
  return s
})

route('PATCH', '/searches/:id', ({ id }, body) => {
  const s = db['Coop Search'].find((x) => x.search_id === id) ?? notFound('Search')
  const fields = ['coop_number', 'search_type', 'search_start_date', 'search_status', 'search_end_date']
  checkSearchDates({ ...s, ...pickFields(body, fields) })
  Object.assign(s, pickFields(body, fields))
  return s
})

// Like the coop_search_check_* triggers in init/03-routines.sql.
function checkSearchDates(s) {
  if (s.search_end_date && s.search_end_date < s.search_start_date) badRequest("A co-op search can't end before it starts")
}

// Skills -------------------------------------------------------------------
route('GET', '/skills', () => [...db.Skills].sort((a, b) => a.skill_name.localeCompare(b.skill_name)))

route('POST', '/skills', (_, body) => {
  requireFields(body, ['skill_name'])
  const existing = db.Skills.find((s) => s.skill_name.toLowerCase() === body.skill_name.trim().toLowerCase())
  if (existing) return existing
  const s = { skill_id: nextId('Skills', 'skill_id'), skill_name: body.skill_name.trim(), skill_category: body.skill_category || null }
  db.Skills.push(s)
  return s
})

route('GET', '/users/:id/skills', ({ id }) =>
  db['User Skills']
    .filter((us) => us.user_id === id)
    .map((us) => ({ ...db.Skills.find((s) => s.skill_id === us.skill_id), ...us }))
    .sort((a, b) => a.skill_name.localeCompare(b.skill_name)))

route('PUT', '/users/:id/skills/:skillId', ({ id, skillId }, body) => {
  if (!db.Skills.some((s) => s.skill_id === skillId)) notFound('Skill')
  let row = db['User Skills'].find((us) => us.user_id === id && us.skill_id === skillId)
  if (!row) {
    row = { user_id: id, skill_id: skillId, proficiency_level: null, years_experience: null }
    db['User Skills'].push(row)
  }
  Object.assign(row, pickFields(body, ['proficiency_level', 'years_experience']))
  return row
})

route('DELETE', '/users/:id/skills/:skillId', ({ id, skillId }) => {
  db['User Skills'] = db['User Skills'].filter((us) => !(us.user_id === id && us.skill_id === skillId))
  return { ok: true }
})

// Companies & platforms ----------------------------------------------------
route('GET', '/companies', () => [...db.Company].sort((a, b) => a.company_name.localeCompare(b.company_name)))

route('POST', '/companies', (_, body) => {
  requireFields(body, ['company_name', 'industry'])
  const c = {
    company_id: nextId('Company', 'company_id'),
    company_name: body.company_name.trim(),
    industry: body.industry.trim(),
    company_website: body.company_website || null,
  }
  db.Company.push(c)
  return c
})

route('GET', '/platforms', () => db.Platform)

// Job postings -------------------------------------------------------------
route('GET', '/postings', (_, __, q) => {
  const userId = q.user_id ? Number(q.user_id) : null
  const searchIds = userId ? userSearchIds(userId) : []
  const text = (q.q || '').toLowerCase()
  return db['Job Posting']
    .map(postingRow)
    .filter((p) =>
      (!text || `${p.job_title} ${p.company_name} ${p.location}`.toLowerCase().includes(text)) &&
      (!q.work_arrangement || p.work_arrangement === q.work_arrangement) &&
      (!q.company_id || p.company_id === Number(q.company_id)))
    .map((p) => ({
      ...p,
      skills: postingSkills(p.posting_id),
      application_id: db.Applications.find((a) => a.posting_id === p.posting_id && searchIds.includes(a.search_id))?.application_id ?? null,
    }))
    .sort((a, b) => b.date_posted.localeCompare(a.date_posted) || b.posting_id - a.posting_id)
})

route('GET', '/postings/:id', ({ id }) => {
  const p = posting(id) ?? notFound('Posting')
  return { ...postingRow(p), skills: postingSkills(id) }
})

const POSTING_FIELDS = [
  'company_id', 'platform_id', 'job_title', 'job_description', 'date_posted', 'location', 'salary_min', 'salary_max',
  'employment_type', 'qualification', 'posting_url', 'salary_unit', 'job_duration', 'coop_type', 'work_arrangement',
]
const POSTING_REQUIRED = POSTING_FIELDS.filter((f) => !['location', 'qualification'].includes(f))

route('POST', '/postings', (_, body) => {
  requireFields(body, POSTING_REQUIRED)
  if (!company(Number(body.company_id))) badRequest('Unknown company_id')
  if (!platform(Number(body.platform_id))) badRequest('Unknown platform_id')
  if (Number(body.salary_min) > Number(body.salary_max)) badRequest('salary_min must be ≤ salary_max')
  const p = { posting_id: nextId('Job Posting', 'posting_id'), ...pickFields(body, POSTING_FIELDS) }
  p.company_id = Number(p.company_id)
  p.platform_id = Number(p.platform_id)
  p.salary_min = Number(p.salary_min).toFixed(2)
  p.salary_max = Number(p.salary_max).toFixed(2)
  db['Job Posting'].push(p)
  for (const s of body.skills ?? []) {
    db['Job Skills'].push({
      posting_id: p.posting_id,
      skill_id: Number(s.skill_id),
      requirement_type: s.requirement_type || 'Required',
      minimum_proficiency: s.minimum_proficiency || null,
    })
  }
  return { ...postingRow(p), skills: postingSkills(p.posting_id) }
})

// Applications -------------------------------------------------------------
route('GET', '/applications', (_, __, q) => {
  const statuses = q.status ? q.status.split(',') : null
  const text = (q.q || '').toLowerCase()
  const location = (q.location || '').toLowerCase()
  const minHourly = q.min_hourly ? Number(q.min_hourly) : null
  return db.Applications
    .filter((a) => !q.search_id || a.search_id === Number(q.search_id))
    .map(applicationRow)
    .filter((r) =>
      (!statuses || statuses.includes(r.application_status)) &&
      (!text || `${r.company_name} ${r.job_title}`.toLowerCase().includes(text)) &&
      (!location || (r.location || '').toLowerCase().includes(location)) &&
      (!q.platform_id || r.platform_id === Number(q.platform_id)) &&
      (!q.work_arrangement || r.work_arrangement === q.work_arrangement) &&
      (minHourly == null || hourlyEquivalent(r.salary_max, r.salary_unit) >= minHourly) &&
      (!q.date_from || r.application_date >= q.date_from) &&
      (!q.date_to || r.application_date <= q.date_to))
    .sort((a, b) => b.application_date.localeCompare(a.application_date) || b.application_id - a.application_id)
})

route('POST', '/applications', (_, body) => {
  requireFields(body, ['search_id', 'posting_id', 'application_date'])
  const searchId = Number(body.search_id)
  const postingId = Number(body.posting_id)
  if (!db['Coop Search'].some((s) => s.search_id === searchId)) badRequest('Unknown search_id')
  if (!posting(postingId)) badRequest('Unknown posting_id')
  if (db.Applications.some((a) => a.search_id === searchId && a.posting_id === postingId)) {
    throw new ApiError(409, 'You already track this posting in this co-op search')
  }
  const status = body.application_status || 'Applied'
  const a = {
    application_id: nextId('Applications', 'application_id'),
    posting_id: postingId,
    application_date: body.application_date,
    application_status: status,
    search_id: searchId,
  }
  db.Applications.push(a)
  db['Status History'].push({
    history_id: nextId('Status History', 'history_id'),
    application_id: a.application_id,
    old_status: null,
    new_status: status,
    change_time: `${a.application_date}T${nowDateTime().slice(11)}`,
  })
  return applicationRow(a)
})

route('GET', '/applications/:id', ({ id }) => {
  const a = application(id) ?? notFound('Application')
  const p = postingRow(posting(a.posting_id))
  const byApp = (r) => r.application_id === id
  return {
    ...applicationRow(a),
    job_description: p.job_description,
    qualification: p.qualification,
    date_posted: p.date_posted,
    job_duration: p.job_duration,
    company_website: p.company_website,
    skills: postingSkills(a.posting_id),
    status_history: db['Status History'].filter(byApp).sort((x, y) => x.change_time.localeCompare(y.change_time)),
    events: db.Application_Events.filter(byApp).sort((x, y) => (x.event_date ?? '').localeCompare(y.event_date ?? '')),
    interviews: db.Interviews.filter(byApp).sort((x, y) => `${x.interview_date}${x.interview_time}`.localeCompare(`${y.interview_date}${y.interview_time}`)),
    offers: db.Offers.filter(byApp).sort((x, y) => x.offer_date.localeCompare(y.offer_date)),
  }
})

route('PATCH', '/applications/:id', ({ id }, body) => {
  const a = application(id) ?? notFound('Application')
  if (body.application_status && !STATUSES.includes(body.application_status)) badRequest('Unknown status')
  if (body.application_status) setStatus(a, body.application_status)
  Object.assign(a, pickFields(body, ['application_date']))
  return applicationRow(a)
})

// Changes an application's status and logs it, like the
// applications_log_status_change trigger in init/03-routines.sql.
function setStatus(a, status) {
  if (status === a.application_status) return
  db['Status History'].push({
    history_id: nextId('Status History', 'history_id'),
    application_id: a.application_id,
    old_status: a.application_status,
    new_status: status,
    change_time: nowDateTime(),
  })
  a.application_status = status
}

route('DELETE', '/applications/:id', ({ id }) => {
  if (!application(id)) notFound('Application')
  // Like the delete_application procedure: children first, then the application.
  const keep = (r) => r.application_id !== id
  db.Interviews = db.Interviews.filter(keep)
  db['Status History'] = db['Status History'].filter(keep)
  db.Application_Events = db.Application_Events.filter(keep)
  db.Offers = db.Offers.filter(keep)
  db.Applications = db.Applications.filter(keep)
  return { ok: true }
})

// Child records: interviews, events, offers ---------------------------------
function childRoutes({ path, table, key, fields, required, check = () => {}, afterInsert = () => {} }) {
  route('POST', `/applications/:id/${path}`, ({ id }, body) => {
    const a = application(id) ?? notFound('Application')
    requireFields(body, required)
    const row = { [key]: nextId(table, key), application_id: id }
    for (const f of fields) row[f] = body[f] === '' || body[f] === undefined ? null : body[f]
    check(row)
    db[table].push(row)
    afterInsert(a)
    return row
  })
  route('PATCH', `/${path}/:id`, ({ id }, body) => {
    const row = db[table].find((r) => r[key] === id) ?? notFound(table)
    check({ ...row, ...pickFields(body, fields) })
    Object.assign(row, pickFields(body, fields))
    return row
  })
  route('DELETE', `/${path}/:id`, ({ id }) => {
    db[table] = db[table].filter((r) => r[key] !== id)
    return { ok: true }
  })
}

childRoutes({
  path: 'interviews', table: 'Interviews', key: 'interview_id',
  fields: ['interview_date', 'interview_time', 'interview_notes', 'interview_status', 'interview_round', 'interview_type', 'interview_result'],
  required: ['interview_date', 'interview_time'],
})
childRoutes({
  path: 'events', table: 'Application_Events', key: 'event_id',
  fields: ['event_type', 'event_date', 'event_status', 'event_notes'],
  required: ['event_type'],
})
childRoutes({
  path: 'offers', table: 'Offers', key: 'offer_id',
  fields: ['offer_date', 'decision_deadline', 'start_date', 'end_date', 'offer_status', 'offer_notes'],
  required: ['offer_date', 'decision_deadline', 'start_date', 'end_date'],
  // Like the offers_check_* and offers_mark_application triggers in init/03-routines.sql.
  check: (o) => {
    if (o.decision_deadline.slice(0, 10) < o.offer_date) badRequest("The decision deadline can't be before the offer date")
    if (o.end_date < o.start_date) badRequest("The end date can't be before the start date")
  },
  afterInsert: (a) => setStatus(a, 'Offer'),
})

// Analytics ----------------------------------------------------------------
route('GET', '/searches/:id/stats', ({ id }) => {
  const apps = db.Applications.filter((a) => a.search_id === id)
  const total = apps.length
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]))
  const reached = Object.fromEntries(STATUSES.map((s) => [s, 0]))
  let responded = 0
  const responseDays = []
  for (const a of apps) {
    byStatus[a.application_status] = (byStatus[a.application_status] ?? 0) + 1
    const r = reachedStatuses(a.application_id)
    r.add('Applied')
    for (const s of r) reached[s] = (reached[s] ?? 0) + 1
    // A "response" is any status change after Applied.
    const firstReply = db['Status History']
      .filter((h) => h.application_id === a.application_id && h.old_status)
      .sort((x, y) => x.change_time.localeCompare(y.change_time))[0]
    if (firstReply) {
      responded++
      responseDays.push((parseDate(firstReply.change_time) - parseDate(a.application_date)) / 86400000)
    }
  }
  const interviewed = apps.filter((a) =>
    reachedStatuses(a.application_id).has('Interviewing') || db.Interviews.some((i) => i.application_id === a.application_id)).length
  const offers = reached.Offer

  // Applications per week (weeks start on Monday), from the first application to today.
  const weekly = []
  if (total) {
    const first = apps.reduce((m, a) => (a.application_date < m ? a.application_date : m), apps[0].application_date)
    const last = apps.reduce((m, a) => (a.application_date > m ? a.application_date : m), apps[0].application_date)
    const end = last > todayISO() ? last : todayISO()
    const monday = (iso) => { const d = parseDate(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return toISODate(d) }
    for (let w = monday(first); w <= end; w = addDays(w, 7)) {
      weekly.push({ week_start: w, count: apps.filter((a) => a.application_date >= w && a.application_date < addDays(w, 7)).length })
    }
  }
  const ratio = (n) => (total ? n / total : null)
  return {
    total,
    by_status: byStatus,
    reached,
    responded,
    interviewed,
    offers,
    response_rate: ratio(responded),
    interview_rate: ratio(interviewed),
    offer_rate: ratio(offers),
    rejection_rate: ratio(byStatus.Rejected),
    interview_to_offer_rate: interviewed ? offers / interviewed : null,
    avg_days_to_response: responseDays.length ? responseDays.reduce((s, d) => s + d, 0) / responseDays.length : null,
    weekly,
  }
})

route('GET', '/searches/:id/upcoming', ({ id }, _, q) => {
  const days = Number(q.days ?? 30)
  const from = q.from ?? todayISO()
  const to = addDays(from, days)
  const apps = new Map(db.Applications.filter((a) => a.search_id === id).map((a) => [a.application_id, applicationRow(a)]))
  const ctx = (appId) => {
    const a = apps.get(appId)
    return { application_id: appId, company_name: a.company_name, job_title: a.job_title, application_status: a.application_status }
  }
  const items = []
  for (const i of db.Interviews) {
    if (!apps.has(i.application_id) || i.interview_status !== 'Scheduled') continue
    if (i.interview_date < from || i.interview_date > to) continue
    items.push({
      kind: 'interview', id: i.interview_id, date: i.interview_date, time: i.interview_time,
      title: `${i.interview_type ?? 'Interview'}${i.interview_round ? ` · Round ${i.interview_round}` : ''}`,
      ...ctx(i.application_id),
    })
  }
  for (const e of db.Application_Events) {
    if (!apps.has(e.application_id) || e.event_status !== 'Upcoming' || !e.event_date) continue
    const d = e.event_date.slice(0, 10)
    // Overdue items stay visible until they are marked done.
    if (d > to) continue
    items.push({ kind: 'event', id: e.event_id, date: d, time: e.event_date.slice(11), title: e.event_type, notes: e.event_notes, overdue: d < from, ...ctx(e.application_id) })
  }
  for (const o of db.Offers) {
    if (!apps.has(o.application_id) || o.offer_status !== 'Pending') continue
    const d = o.decision_deadline.slice(0, 10)
    if (d > to) continue
    items.push({ kind: 'offer', id: o.offer_id, date: d, time: o.decision_deadline.slice(11), title: 'Offer decision deadline', overdue: d < from, ...ctx(o.application_id) })
  }
  return items.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
})

route('GET', '/searches/:id/activity', ({ id }, _, q) => {
  const limit = Number(q.limit ?? 10)
  const apps = new Map(db.Applications.filter((a) => a.search_id === id).map((a) => [a.application_id, a]))
  return db['Status History']
    .filter((h) => apps.has(h.application_id))
    .sort((a, b) => b.change_time.localeCompare(a.change_time) || b.history_id - a.history_id)
    .slice(0, limit)
    .map((h) => {
      const r = applicationRow(apps.get(h.application_id))
      return { ...h, company_name: r.company_name, job_title: r.job_title }
    })
})

// ---- entry point ----------------------------------------------------------

const LATENCY_MS = 120

export async function handle(method, path, { query = {}, body, token } = {}) {
  await new Promise((r) => setTimeout(r, LATENCY_MS))
  for (const r of routes) {
    if (r.method !== method) continue
    const m = path.match(r.re)
    if (!m) continue
    const params = Object.fromEntries(r.keys.map((k, i) => [k, Number(m[i + 1])]))
    // Work on a copy so a failed request leaves the saved data untouched.
    const snapshot = JSON.stringify(db)
    try {
      const result = r.handler(params, body ?? {}, query, token)
      if (method !== 'GET') persist()
      return structuredClone(result)
    } catch (err) {
      db = JSON.parse(snapshot)
      throw err
    }
  }
  throw new ApiError(404, `No mock route for ${method} ${path}`)
}
