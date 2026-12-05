// Screens shown before the main app: sign in, sign up, password reset,
// email verification, first-time profile, and setup/loading states.
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BrandMark } from '../../components/Layout.jsx'
import { IconAlert, IconMail } from '../../components/Icons.jsx'
import { api } from '../../api/client.js'
import { Field, Select } from '../../components/ui.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { MISSING_FIREBASE_CONFIG, authErrorMessage } from '../../lib/authConfig.js'
import { useSession } from '../../context/SessionContext.jsx'
import { discardPendingProfile, savePendingProfile } from '../../lib/pendingProfile.js'
import { SEARCH_TYPES } from '../../lib/constants.js'
import { todayISO } from '../../lib/format.js'

/** Google's "G", for the Sign in with Google button (keeps its own colors). */
function GoogleMark(props) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" {...props}>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

/** Runs an async action with a busy flag and a readable error. */
function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const run = useCallback(async (fn) => {
    setBusy(true)
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError(authErrorMessage(e))
      return undefined
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, setError, run }
}

function AuthShell({ title, subtitle, children, footer, wide }) {
  return (
    <div className="auth-page">
      <div className={`auth-card card ${wide ? 'auth-card-wide' : ''}`}>
        <div className="brand auth-brand"><BrandMark /> Application Tracker</div>
        <h1>{title}</h1>
        {subtitle && <p className="muted auth-subtitle">{subtitle}</p>}
        {children}
      </div>
      {footer && <div className="auth-footer small muted">{footer}</div>}
    </div>
  )
}

function FormError({ children }) {
  if (!children) return null
  return <div className="auth-error" role="alert"><IconAlert /> <span>{children}</span></div>
}

/** Explains how sign-in behaves in sample-data mode and with the Firebase emulator. */
function ModeNote({ onUseSample }) {
  const auth = useAuth()
  if (auth.mode === 'demo') {
    return (
      <div className="auth-note">
        <strong>Sample-data mode.</strong> No real accounts: any password works.
        Use <button type="button" className="link-button" onClick={onUseSample}>{auth.sampleEmail}</button> to
        see the sample student&apos;s data, or any other email to start empty.
      </div>
    )
  }
  if (auth.usingEmulator) {
    return (
      <div className="auth-note">
        <strong>Firebase emulator.</strong> Accounts are local test accounts and no emails are sent.
        Verification and reset links appear in the emulator&apos;s terminal, or open the emulator UI at
        {' '}<a href="http://127.0.0.1:4000/auth" target="_blank" rel="noreferrer">127.0.0.1:4000</a>.
      </div>
    )
  }
  return null
}

function GoogleButton({ action }) {
  const auth = useAuth()
  return (
    <>
      <button type="button" className="btn btn-block" disabled={action.busy}
        onClick={() => action.run(() => auth.signInWithGoogle())}>
        <GoogleMark width="18" height="18" /> Continue with Google
      </button>
      <div className="auth-divider"><span>or</span></div>
    </>
  )
}

export function Login() {
  const auth = useAuth()
  const [params] = useSearchParams()
  const [email, setEmail] = useState(params.get('email') ?? '')
  const [password, setPassword] = useState('')
  const action = useAction()

  function submit(e) {
    e.preventDefault()
    action.run(() => auth.signIn(email.trim(), password))
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle="Track your co-op applications from submission to offer."
      footer={<>New here? <Link to="/signup">Create an account</Link></>}
    >
      {auth.expiredMessage && <FormError>{auth.expiredMessage}</FormError>}
      <ModeNote onUseSample={() => { setEmail(auth.sampleEmail); setPassword('sample') }} />
      <GoogleButton action={action} />
      <form className="stack auth-form" onSubmit={submit}>
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required autoFocus
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <input className="input" type="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="row">
          <span className="spacer" />
          <Link className="small" to={`/reset-password${email ? `?email=${encodeURIComponent(email)}` : ''}`}>
            Forgot password?
          </Link>
        </div>
        <FormError>{action.error}</FormError>
        <button className="btn btn-primary btn-block" disabled={action.busy}>
          {action.busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  )
}

export function Signup() {
  const auth = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [profile, setProfile] = useState(EMPTY_PROFILE)
  const action = useAction()

  function submit(e) {
    e.preventDefault()
    if (password !== confirm) {
      action.setError("The passwords don't match.")
      return
    }
    action.run(async () => {
      // Saved first: in sample-data mode the new account is signed in immediately.
      savePendingProfile(email, cleanProfile(profile))
      try {
        await auth.signUp(email.trim(), password)
      } catch (err) {
        discardPendingProfile()
        throw err
      }
    })
  }

  return (
    <AuthShell
      wide
      title="Create your account"
      subtitle="We'll email you a link to confirm your address, then you're in."
      footer={<>Already have an account? <Link to="/login">Sign in</Link></>}
    >
      <ModeNote onUseSample={() => setEmail(auth.sampleEmail)} />
      <GoogleButton action={action} />
      <form className="auth-form" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Email" required className="span-2">
            <input className="input" type="email" autoComplete="email" required autoFocus
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Password" required>
            <input className="input" type="password" autoComplete="new-password" required minLength={6}
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Confirm password" required>
            <input className="input" type="password" autoComplete="new-password" required minLength={6}
              value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
        </div>
        <h2 className="auth-section">About you</h2>
        <ProfileFields v={profile} setV={setProfile} />
        <FormError>{action.error}</FormError>
        <button className="btn btn-primary btn-block" style={{ marginTop: 18 }} disabled={action.busy}>
          {action.busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  )
}

export function ResetPassword() {
  const auth = useAuth()
  const [params] = useSearchParams()
  const [email, setEmail] = useState(params.get('email') ?? '')
  const [sentTo, setSentTo] = useState(null)
  const action = useAction()

  async function submit(e) {
    e.preventDefault()
    const address = email.trim()
    await action.run(async () => {
      try {
        await auth.sendPasswordReset(address)
      } catch (err) {
        // Don't reveal whether an account exists.
        if (err.code !== 'auth/user-not-found') throw err
      }
      setSentTo(address)
    })
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle={sentTo ? null : "Enter your account's email and we'll send you a link to choose a new password."}
      footer={<Link to={`/login${email ? `?email=${encodeURIComponent(email)}` : ''}`}>Back to sign in</Link>}
    >
      {sentTo ? (
        <div className="auth-sent">
          <IconMail />
          <p>If there&apos;s an account for <strong>{sentTo}</strong>, a reset link is on its way. Check your inbox and spam folder.</p>
        </div>
      ) : (
        <form className="stack auth-form" onSubmit={submit}>
          <Field label="Email">
            <input className="input" type="email" autoComplete="email" required autoFocus
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <FormError>{action.error}</FormError>
          <button className="btn btn-primary btn-block" disabled={action.busy}>
            {action.busy ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
    </AuthShell>
  )
}

export function VerifyEmail() {
  const auth = useAuth()
  const [notice, setNotice] = useState(null)
  const action = useAction()
  const { reload } = auth

  // Check again whenever the user comes back to this tab (e.g. from their inbox).
  useEffect(() => {
    const onFocus = () => { reload().catch(() => {}) }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [reload])

  async function check() {
    setNotice(null)
    await action.run(async () => {
      await auth.reload()
      setNotice("Your email isn't verified yet. Open the link in the email, then try again.")
    })
  }

  async function resend() {
    setNotice(null)
    await action.run(async () => {
      await auth.sendVerification()
      setNotice('Sent. Check your inbox and spam folder.')
    })
  }

  return (
    <AuthShell
      title="Verify your email"
      footer={<>Wrong account? <button type="button" className="link-button" onClick={() => auth.signOut()}>Sign out</button></>}
    >
      <div className="auth-sent">
        <IconMail />
        <p>We sent a verification link to <strong>{auth.account.email}</strong>. Open it, then come back here and your account will be ready.</p>
      </div>
      <ModeNote />
      {notice && <div className="auth-note">{notice}</div>}
      <FormError>{action.error}</FormError>
      <div className="stack auth-form">
        <button className="btn btn-primary btn-block" disabled={action.busy} onClick={check}>I&apos;ve verified my email</button>
        <button className="btn btn-block" disabled={action.busy} onClick={resend}>Send the link again</button>
      </div>
    </AuthShell>
  )
}

const DEGREES = ["Bachelor's", "Master's", 'PhD', 'Associate']
const EMPTY_PROFILE = {
  first_name: '', last_name: '', school: '', major: '', degree_level: '', graduation_year: '', search_type: 'Co-op',
}

/** Form values → the POST /me body, plus the kind of search to start. */
function cleanProfile(v) {
  return {
    first_name: v.first_name.trim(),
    last_name: v.last_name.trim(),
    school: v.school.trim() || null,
    major: v.major.trim() || null,
    degree_level: v.degree_level || null,
    graduation_year: v.graduation_year ? Number(v.graduation_year) : null,
    search_type: v.search_type,
  }
}

function ProfileFields({ v, setV, autoFocus }) {
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }))
  return (
    <div className="form-grid">
      <Field label="First name" required>
        <input className="input" required autoFocus={autoFocus} autoComplete="given-name" maxLength={100}
          value={v.first_name} onChange={set('first_name')} />
      </Field>
      <Field label="Last name" required>
        <input className="input" required autoComplete="family-name" maxLength={100}
          value={v.last_name} onChange={set('last_name')} />
      </Field>
      <Field label="School" className="span-2">
        <input className="input" autoComplete="organization" maxLength={100} placeholder="Northeastern University"
          value={v.school} onChange={set('school')} />
      </Field>
      <Field label="Major">
        <input className="input" maxLength={45} placeholder="Computer Science" value={v.major} onChange={set('major')} />
      </Field>
      <Field label="Degree">
        <Select value={v.degree_level} onChange={set('degree_level')} placeholder="—" options={DEGREES} />
      </Field>
      <Field label="Graduation year">
        <input className="input" type="number" min="2000" max="2100" placeholder="2028"
          value={v.graduation_year} onChange={set('graduation_year')} />
      </Field>
      <Field label="Looking for" required>
        <Select value={v.search_type} onChange={set('search_type')} options={SEARCH_TYPES} />
      </Field>
    </div>
  )
}

/** For accounts that arrive without the sign-up form's details (Google sign-in, or another browser). */
export function CreateProfile() {
  const auth = useAuth()
  const { createProfile } = useSession()
  const [first, ...rest] = (auth.account.name ?? '').split(' ')
  const [v, setV] = useState({ ...EMPTY_PROFILE, first_name: first ?? '', last_name: rest.join(' ') })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await createProfile(cleanProfile(v))
    } catch (ex) {
      setError(ex.message)
      setBusy(false)
    }
  }

  return (
    <AuthShell
      wide
      title="Set up your profile"
      subtitle="A few details about your studies. You can change them later on the Profile page."
      footer={<>Signed in as {auth.account.email}. <button type="button" className="link-button" onClick={() => auth.signOut()}>Sign out</button></>}
    >
      <form onSubmit={submit} className="auth-form">
        <ProfileFields v={v} setV={setV} autoFocus={!v.first_name} />
        <FormError>{error}</FormError>
        <button className="btn btn-primary btn-block" style={{ marginTop: 18 }} disabled={busy}>
          {busy ? 'Saving…' : 'Continue'}
        </button>
      </form>
    </AuthShell>
  )
}

/** Every page works inside a co-op search, so a new user starts one first. */
export function FirstSearch() {
  const auth = useAuth()
  const { user, refresh, setSearchId } = useSession()
  const [type, setType] = useState('Co-op')
  const [start, setStart] = useState(todayISO())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const s = await api.createSearch(user.user_id, {
        coop_number: 1, search_type: type, search_start_date: start, search_status: 'Active',
      })
      setSearchId(s.search_id)
      await refresh()
    } catch (ex) {
      setError(ex.message)
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title={`Welcome, ${user.first_name}`}
      subtitle="Start your first search. Each co-op cycle keeps its own applications and stats, and you can add more searches later on the Profile page."
      footer={<button type="button" className="link-button" onClick={() => auth.signOut()}>Sign out</button>}
    >
      <form onSubmit={submit} className="auth-form">
        <div className="form-grid">
          <Field label="Looking for" required>
            <Select value={type} onChange={(e) => setType(e.target.value)} options={SEARCH_TYPES} />
          </Field>
          <Field label="Started" required>
            <input className="input" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
        </div>
        <FormError>{error}</FormError>
        <button className="btn btn-primary btn-block" style={{ marginTop: 18 }} disabled={busy}>
          {busy ? 'Starting…' : 'Start tracking'}
        </button>
      </form>
    </AuthShell>
  )
}

export function FullPageLoading({ label = 'Loading…' }) {
  return (
    <div className="auth-page" aria-busy="true">
      <div className="auth-loading"><BrandMark /><span className="muted">{label}</span></div>
    </div>
  )
}

export function SessionError({ error, onRetry }) {
  const auth = useAuth()
  return (
    <AuthShell
      title="Can't load your account"
      footer={<button type="button" className="link-button" onClick={() => auth.signOut()}>Sign out</button>}
    >
      <FormError>{error?.message ?? 'Something went wrong.'}</FormError>
      <p className="small muted">Make sure the FastAPI backend is running on port 8000 and the database container is up.</p>
      <button className="btn btn-primary btn-block" onClick={onRetry}>Try again</button>
    </AuthShell>
  )
}

export function SetupNeeded() {
  const auth = useAuth()
  return (
    <AuthShell wide title="Firebase isn't set up" subtitle="Sign-in uses Firebase Authentication, and this copy of the app has no Firebase settings.">
      {auth.loadError && <FormError>{auth.loadError.message}</FormError>}
      <p className="small" style={{ marginTop: 14 }}>Missing from <code>frontend/.env.local</code>: {MISSING_FIREBASE_CONFIG.map((k) => <code key={k}>{k} </code>)}</p>
      <ol className="small auth-steps">
        <li>For local development, copy the Firebase emulator settings from <code>frontend/.env.example</code> into <code>.env.local</code> and start the emulator (see the README).</li>
        <li>Or paste your Firebase project&apos;s web app config into <code>.env.local</code>.</li>
        <li>Restart <code>npm run dev</code>.</li>
      </ol>
      <p className="small muted">To run without a backend instead, remove <code>VITE_API_MODE=http</code> to use sample data.</p>
    </AuthShell>
  )
}
