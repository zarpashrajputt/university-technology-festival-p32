import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { ErrorBox, EventSummary, SuccessBox } from '../components';

/* View 6 — Participant Dashboard */
export function ParticipantDashboardPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/api/participant/dashboard').then(setData).catch(setError);
  }, []);

  return (
    <>
      <h1>Participant Dashboard</h1>
      <ErrorBox error={error} />
      {data && (
        <>
          <section className="card">
            <h2>Personal details</h2>
            <dl className="details">
              <div>
                <dt>Name</dt>
                <dd>{data.user.name}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{data.user.email}</dd>
              </div>
              <div>
                <dt>University</dt>
                <dd>{data.user.university}</dd>
              </div>
              <div>
                <dt>Division</dt>
                <dd>{data.user.division}</dd>
              </div>
              <div>
                <dt>Festival clock</dt>
                <dd>{data.festival.clockPKT}</dd>
              </div>
            </dl>
            <p>
              <strong>Confirmed entries:</strong> {data.confirmedCount} · <strong>Remaining allowance:</strong> {data.remainingAllowance}
              {data.unreadCount > 0 ? <> · <Link to="/notifications">{data.unreadCount} unread notifications</Link></> : null}
            </p>
            <p>
              <Link to="/my-entries">My Entries</Link> · <Link to="/my-teams">My Teams</Link> ·
              <Link to="/invitations"> Invitations</Link> · <Link to="/profile">My Profile</Link>
            </p>
          </section>

          <h2>Open events</h2>
          {data.openEvents.length === 0 ? (
            <p className="card empty-state">No events are open for registration at the current festival clock.</p>
          ) : (
            <div className="grid">
              {data.openEvents.map((event) => (
                <EventSummary key={event.code} event={event} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

/* View 7 — My Profile (edit name and university only) */
export function MyProfilePage() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [university, setUniversity] = useState(user?.university || '');
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setUniversity(user.university || '');
    }
  }, [user]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const data = await api('/api/participant/profile', {
        method: 'PATCH',
        body: { name, university },
      });
      setUser(data.user);
      setSuccess('Profile saved.');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>My Profile</h1>
      <form className="card form-card" onSubmit={handleSubmit}>
        <ErrorBox error={error} />
        <SuccessBox message={success} />
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="university">University</label>
          <input
            id="university"
            required
            value={university}
            onChange={(e) => setUniversity(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" value={user?.email || ''} disabled />
        </div>
        <div className="field">
          <label htmlFor="division">Division</label>
          <input id="division" value={user?.division || ''} disabled />
        </div>
        <div className="field">
          <label htmlFor="role">Role</label>
          <input id="role" value={user?.role || ''} disabled />
        </div>
        <button type="submit" className="button" disabled={busy}>
          Save
        </button>
      </form>
    </>
  );
}
