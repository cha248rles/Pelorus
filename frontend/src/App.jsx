import { BrowserRouter, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import { AuthProvider, useAuth } from './context/AuthContext.jsx'
import { SessionProvider, useSession } from './context/SessionContext.jsx'
import { ToastProvider } from './context/ToastContext.jsx'
import ApplicationDetail from './pages/ApplicationDetail.jsx'
import Applications from './pages/Applications.jsx'
import Dashboard from './pages/Dashboard.jsx'
import NotFound from './pages/NotFound.jsx'
import Postings from './pages/Postings.jsx'
import Profile from './pages/Profile.jsx'
import Upcoming from './pages/Upcoming.jsx'
import {
  CreateProfile, FirstSearch, FullPageLoading, Login, ResetPassword, SessionError, SetupNeeded, Signup, VerifyEmail,
} from './pages/auth/AuthPages.jsx'

const AUTH_PATHS = ['/login', '/signup', '/reset-password']

/** Only same-site paths, so ?next= can't send people to another website. */
function safeNext(next) {
  const ok = next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')
  return ok && !AUTH_PATHS.includes(next.split('?')[0]) ? next : '/'
}

function SignedOutRoutes() {
  const location = useLocation()
  const next = encodeURIComponent(location.pathname + location.search)
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route path="signup" element={<Signup />} />
      <Route path="reset-password" element={<ResetPassword />} />
      <Route path="*" element={<Navigate to={location.pathname === '/' ? '/login' : `/login?next=${next}`} replace />} />
    </Routes>
  )
}

function BackToApp() {
  const [params] = useSearchParams()
  return <Navigate to={safeNext(params.get('next'))} replace />
}

function SignedInApp() {
  const session = useSession()
  if (session.state === 'loading') return <FullPageLoading label="Loading your account…" />
  if (session.state === 'error') return <SessionError error={session.error} onRetry={session.refresh} />
  if (session.state === 'needs-profile') return <CreateProfile />
  if (!session.searches.length) return <FirstSearch />
  return (
    <Routes>
      {AUTH_PATHS.map((p) => <Route key={p} path={p} element={<BackToApp />} />)}
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="applications" element={<Applications />} />
        <Route path="applications/:id" element={<ApplicationDetail />} />
        <Route path="upcoming" element={<Upcoming />} />
        <Route path="postings" element={<Postings />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

function AuthGate() {
  const auth = useAuth()
  if (auth.status === 'misconfigured' || auth.loadError) return <SetupNeeded />
  if (auth.status === 'loading') return <FullPageLoading />
  if (auth.status === 'signed-out') return <SignedOutRoutes />
  if (auth.status === 'unverified') return <VerifyEmail />
  // Keyed by account so switching accounts starts from a clean session.
  return (
    <SessionProvider key={auth.account.uid}>
      <SignedInApp />
    </SessionProvider>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <AuthGate />
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}
