// One place for every backend call. In "mock" mode requests are answered in
// the browser by ./mock/server.js; in "http" mode they go to FastAPI under /api.
// Both use the same paths and payloads, documented in frontend/API.md.

export const API_MODE = import.meta.env.VITE_API_MODE === 'http' ? 'http' : 'mock'
const BASE = import.meta.env.VITE_API_BASE ?? '/api'

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// The auth provider plugs in here: a function returning the current Firebase
// ID token, and a callback for when the backend says the session is no good.
let getToken = async () => null
let onUnauthorized = () => {}
export function configureAuth(options) {
  getToken = options.getToken
  onUnauthorized = options.onUnauthorized
}

function cleanQuery(query = {}) {
  return Object.fromEntries(
    Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  )
}

async function request(method, path, { query, body } = {}) {
  const q = cleanQuery(query)
  const token = await getToken()
  if (API_MODE === 'mock') {
    const { handle } = await import('./mock/server.js')
    try {
      return await handle(method, path, { query: q, body, token })
    } catch (err) {
      throw new ApiError(err.status ?? 500, err.message)
    }
  }

  const qs = new URLSearchParams(q).toString()
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${BASE}${path}${qs ? `?${qs}` : ''}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`
    try {
      const data = await res.json()
      // FastAPI puts errors in "detail" (a string, or a list for validation errors).
      if (typeof data.detail === 'string') message = data.detail
      else if (Array.isArray(data.detail)) message = data.detail.map((d) => d.msg).join('; ')
    } catch {
      // Body wasn't JSON; keep the status text.
    }
    if (res.status === 401) onUnauthorized(message)
    throw new ApiError(res.status, message)
  }
  return res.status === 204 ? null : res.json()
}

const get = (path, query) => request('GET', path, { query })
const post = (path, body) => request('POST', path, { body })
const patch = (path, body) => request('PATCH', path, { body })
const put = (path, body) => request('PUT', path, { body })
const del = (path) => request('DELETE', path)

export const api = {
  // The signed-in account. getMe 404s until the user creates their profile.
  getMe: () => get('/me'),
  createMe: (profile) => post('/me', profile),
  deleteMe: () => del('/me'),

  // Users and profile
  getUser: (userId) => get(`/users/${userId}`),
  updateUser: (userId, changes) => patch(`/users/${userId}`, changes),
  listSearches: (userId) => get(`/users/${userId}/searches`),
  createSearch: (userId, search) => post(`/users/${userId}/searches`, search),
  updateSearch: (searchId, changes) => patch(`/searches/${searchId}`, changes),

  // Skills
  listSkills: () => get('/skills'),
  createSkill: (skill) => post('/skills', skill),
  listUserSkills: (userId) => get(`/users/${userId}/skills`),
  setUserSkill: (userId, skillId, values) => put(`/users/${userId}/skills/${skillId}`, values),
  removeUserSkill: (userId, skillId) => del(`/users/${userId}/skills/${skillId}`),

  // Reference data
  listCompanies: () => get('/companies'),
  createCompany: (company) => post('/companies', company),
  listPlatforms: () => get('/platforms'),

  // Job postings
  listPostings: (filters) => get('/postings', filters),
  getPosting: (postingId) => get(`/postings/${postingId}`),
  createPosting: (posting) => post('/postings', posting),

  // Applications
  listApplications: (filters) => get('/applications', filters),
  getApplication: (id) => get(`/applications/${id}`),
  createApplication: (application) => post('/applications', application),
  updateApplication: (id, changes) => patch(`/applications/${id}`, changes),
  deleteApplication: (id) => del(`/applications/${id}`),

  addInterview: (appId, interview) => post(`/applications/${appId}/interviews`, interview),
  updateInterview: (id, changes) => patch(`/interviews/${id}`, changes),
  deleteInterview: (id) => del(`/interviews/${id}`),

  addEvent: (appId, event) => post(`/applications/${appId}/events`, event),
  updateEvent: (id, changes) => patch(`/events/${id}`, changes),
  deleteEvent: (id) => del(`/events/${id}`),

  addOffer: (appId, offer) => post(`/applications/${appId}/offers`, offer),
  updateOffer: (id, changes) => patch(`/offers/${id}`, changes),
  deleteOffer: (id) => del(`/offers/${id}`),

  // Analytics for one co-op search
  getStats: (searchId) => get(`/searches/${searchId}/stats`),
  getUpcoming: (searchId, days = 30) => get(`/searches/${searchId}/upcoming`, { days }),
  getActivity: (searchId, limit = 8) => get(`/searches/${searchId}/activity`, { limit }),
}

export async function resetSampleData() {
  const { resetMockDatabase } = await import('./mock/server.js')
  resetMockDatabase()
}
