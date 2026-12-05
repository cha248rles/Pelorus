import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import { SessionProvider } from './context/SessionContext.jsx'
import { ToastProvider } from './context/ToastContext.jsx'
import ApplicationDetail from './pages/ApplicationDetail.jsx'
import Applications from './pages/Applications.jsx'
import Dashboard from './pages/Dashboard.jsx'
import NotFound from './pages/NotFound.jsx'
import Postings from './pages/Postings.jsx'
import Profile from './pages/Profile.jsx'
import Upcoming from './pages/Upcoming.jsx'

export default function App() {
  return (
    <ToastProvider>
      <SessionProvider>
        <BrowserRouter>
          <Routes>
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
        </BrowserRouter>
      </SessionProvider>
    </ToastProvider>
  )
}
