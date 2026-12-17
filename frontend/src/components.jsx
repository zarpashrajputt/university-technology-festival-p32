import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';

export function Layout({ children }) {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate('/');
  }

  return (
    <div className="shell">
      <header className="topbar">
        <Link className="brand" to="/">
          University Technology Festival <span className="profile-badge">P32</span>
        </Link>
        <nav className="menu" aria-label="Main menu">
          <Link to="/">Home</Link>
          <Link to="/events">Events</Link>
          {!loading && !user && (
            <>
              <Link to="/register">Register</Link>
              <Link to="/sign-in">Sign In</Link>
            </>
          )}
          {user?.role === 'participant' && (
            <>
              <Link to="/participant">Participant Dashboard</Link>
              <Link to="/profile">My Profile</Link>
            </>
          )}
          {user?.role === 'organizer' && (
            <>
              <Link to="/organizer">Organizer Dashboard</Link>
              <Link to="/organizer/events">Manage Events</Link>
            </>
          )}
          {user?.role === 'admin' && (
            <>
              <Link to="/admin">Admin Dashboard</Link>
              <Link to="/admin/users">Users</Link>
            </>
          )}
          {user && (
            <>
              <span className="identity" title={user.email}>
                {user.name} ({user.role})
              </span>
              <button type="button" className="button button-small" onClick={handleSignOut}>
                Sign Out
              </button>
            </>
          )}
        </nav>
      </header>
      <main className="page">{children}</main>
      <footer className="footer">
        University Technology Festival · Profile P32 · All times Asia/Pakistan (PKT)
      </footer>
    </div>
  );
}

/**
 * Frontend guard for restricted views. Signed-out visitors are sent to
 * Sign In (and returned afterwards); the wrong role sees a clear reason.
 * The backend enforces the same rules on every API route regardless.
 */
export function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <p className="muted">Loading…</p>;
  if (!user) {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <section className="card">
        <h1>Access Denied</h1>
        <p className="error" role="alert">
          This view requires the {roles.join(' or ')} role. You are signed in as {user.name} (
          {user.role}), so nothing is shown here.
        </p>
        <p>
          <Link to="/">Go to Home</Link>
        </p>
      </section>
    );
  }
  return children;
}

export function ErrorBox({ error }) {
  if (!error) return null;
  return (
    <p className="error" role="alert">
      {typeof error === 'string' ? error : error.message}
    </p>
  );
}

export function SuccessBox({ message }) {
  if (!message) return null;
  return (
    <p className="success" role="status">
      {message}
    </p>
  );
}

export function StateBadge({ state }) {
  return <span className={`badge badge-${state.toLowerCase()}`}>{state}</span>;
}

export function EventSummary({ event }) {
  return (
    <article className="card event-card">
      <div className="event-card-head">
        <span className="event-code">{event.code}</span>
        <StateBadge state={event.state} />
      </div>
      <h3>
        <Link to={`/events/${event.code}`}>{event.title}</Link>
      </h3>
      <dl className="details">
        <div>
          <dt>Format</dt>
          <dd>{event.format}</dd>
        </div>
        <div>
          <dt>Fee</dt>
          <dd>PKR {event.fee}</dd>
        </div>
        <div>
          <dt>Closing time</dt>
          <dd>{event.closingAtPKT}</dd>
        </div>
        <div>
          <dt>State</dt>
          <dd>{event.state}</dd>
        </div>
      </dl>
    </article>
  );
}

export function CountsGrid({ counts }) {
  const items = [
    ['Draft', counts.Draft],
    ['Upcoming', counts.Upcoming],
    ['Open', counts.Open],
    ['Closed', counts.Closed],
    ['Published', counts.published],
    ['Total', counts.total],
  ];
  return (
    <div className="counts">
      {items.map(([label, value]) => (
        <div className="count-card" key={label}>
          <span className="count-value">{value}</span>
          <span className="count-label">{label}</span>
        </div>
      ))}
    </div>
  );
}

/** "2027-01-10 09:00 PKT" -> "2027-01-10T09:00" for datetime-local inputs. */
export function pktToInputValue(pktText) {
  if (!pktText) return '';
  return pktText.replace(' PKT', '').replace(' ', 'T');
}
