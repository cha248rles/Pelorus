import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { API_MODE, resetSampleData } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useSession } from '../context/SessionContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import {
  IconBriefcase, IconCalendar, IconDashboard, IconList, IconLogOut, IconMenu, IconMoon, IconRefresh, IconSun, IconUser,
} from './Icons.jsx'

const NAV = [
  { to: '/', label: 'Dashboard', icon: IconDashboard, end: true },
  { to: '/applications', label: 'Applications', icon: IconList },
  { to: '/upcoming', label: 'Upcoming', icon: IconCalendar },
  { to: '/postings', label: 'Job postings', icon: IconBriefcase },
  { to: '/profile', label: 'Profile', icon: IconUser },
]

const THEME_KEY = 'application-tracker:theme'

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY))
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
  const effective = theme ?? (systemDark ? 'dark' : 'light')
  useEffect(() => {
    if (theme) {
      document.documentElement.dataset.theme = theme
      localStorage.setItem(THEME_KEY, theme)
    }
  }, [theme])
  return [effective, () => setTheme(effective === 'dark' ? 'light' : 'dark')]
}

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path d="M9 17l5 5 9-11" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function Layout() {
  const { searches, searchId, setSearchId, user, reloadAll, error } = useSession()
  const auth = useAuth()
  const toast = useToast()
  const [theme, toggleTheme] = useTheme()
  const [navOpen, setNavOpen] = useState(false)
  const location = useLocation()

  useEffect(() => setNavOpen(false), [location.pathname])

  async function onReset() {
    if (!confirm('Replace everything with fresh sample data? Your changes in this browser will be lost.')) return
    await resetSampleData()
    reloadAll()
    toast.success('Sample data restored')
  }

  return (
    <div className={`shell ${navOpen ? 'nav-open' : ''}`}>
      <header className="mobile-bar">
        <button className="btn btn-ghost btn-icon" onClick={() => setNavOpen(true)} aria-label="Open menu"><IconMenu /></button>
        <div className="brand" style={{ padding: 0 }}><BrandMark /> Application Tracker</div>
      </header>
      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}

      <aside className="sidebar">
        <div className="brand"><BrandMark /> Application Tracker</div>
        <nav className="nav" aria-label="Main">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}><Icon /> {label}</NavLink>
          ))}
        </nav>

        <div className="sidebar-section">
          <label className="sidebar-label" htmlFor="search-switcher">Co-op search</label>
          <select
            id="search-switcher"
            className="select"
            value={searchId ?? ''}
            onChange={(e) => setSearchId(Number(e.target.value))}
            disabled={!searches.length}
          >
            {searches.map((s) => (
              <option key={s.search_id} value={s.search_id}>
                Co-op #{s.coop_number} · {s.search_status}
              </option>
            ))}
          </select>
        </div>

        <div className="sidebar-footer">
          {user && (
            <div className="account">
              <div className="account-text">
                <strong>{user.first_name} {user.last_name}</strong>
                <span className="small muted" title={user.email}>{user.email}</span>
              </div>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => auth.signOut()} title="Sign out" aria-label="Sign out">
                <IconLogOut />
              </button>
            </div>
          )}
          <div className="row">
            <span className="mode-pill" title={API_MODE === 'mock' ? 'Using sample data stored in this browser' : 'Connected to the FastAPI backend'}>
              <span className={`mode-dot ${API_MODE === 'http' ? 'live' : ''}`} />
              {API_MODE === 'mock' ? 'Sample data' : 'Live API'}
            </span>
            <span className="spacer" />
            {API_MODE === 'mock' && (
              <button className="btn btn-ghost btn-icon btn-sm" onClick={onReset} title="Reset sample data" aria-label="Reset sample data">
                <IconRefresh />
              </button>
            )}
            <button className="btn btn-ghost btn-icon btn-sm" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
              {theme === 'dark' ? <IconSun /> : <IconMoon />}
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        {error && (
          <div className="error-banner" role="alert">
            Couldn&apos;t reach the backend ({error.message}). {API_MODE === 'http' && 'Is the FastAPI server running on port 8000?'}
          </div>
        )}
        <Outlet />
      </main>
    </div>
  )
}
