import { Link } from 'react-router-dom'
import { EmptyState } from '../components/ui.jsx'

export default function NotFound() {
  return (
    <div className="card">
      <EmptyState title="Page not found" action={<Link className="btn" to="/">Go to dashboard</Link>}>
        That page doesn&apos;t exist.
      </EmptyState>
    </div>
  )
}
