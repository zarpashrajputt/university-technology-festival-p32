import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { ErrorBox, SuccessBox } from '../components';

const label = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function MyEntriesPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const load = useCallback(() => api('/api/participant/entries').then(setData).catch(setError), []);
  useEffect(() => { load(); }, [load]);
  async function withdraw(entry) {
    setError(null); setSuccess(null);
    try {
      await api(`/api/participant/entries/${entry.id}/withdraw`, { method: 'POST', body: {} });
      setSuccess(`Entry for ${entry.eventCode} withdrawn.`);
      await load();
    } catch (err) { setError(err); }
  }
  return (
    <>
      <h1>My Entries</h1>
      <ErrorBox error={error} /><SuccessBox message={success} />
      {data && (
        <>
          <section className="card">
            <p>Festival clock: {data.festival.clockPKT}</p>
            <p><strong>Confirmed entries:</strong> {data.confirmedCount} of {data.limit} ·
              <strong> Remaining allowance:</strong> {data.remainingAllowance}</p>
          </section>
          {data.entries.length === 0 && <p className="card empty-state">No entries yet. <Link to="/events">Browse Events</Link></p>}
          {data.entries.map((entry) => (
            <section className="card" key={entry.id}>
              <div className="event-card-head">
                <span className="event-code">{entry.eventCode}</span>
                <span className={`badge badge-${entry.status}`}>{entry.statusLabel}</span>
              </div>
              <dl className="details">
                <div><dt>Entry ID</dt><dd className="mono">{entry.id}</dd></div>
                <div><dt>Type</dt><dd>{entry.type === 'team' ? `Team: ${entry.teamName}` : 'Workshop (individual)'}</dd></div>
                <div><dt>Division</dt><dd>{entry.division}</dd></div>
                <div><dt>Submitted</dt><dd>{entry.submittedAtPKT}</dd></div>
                <div><dt>Confirmed</dt><dd>{entry.confirmedAtPKT || '—'}</dd></div>
                {entry.withdrawalReason && <div><dt>Withdrawal reason</dt><dd>{entry.withdrawalReason}</dd></div>}
              </dl>
              <p><strong>Roster:</strong> {entry.roster.map((m) => `${m.name} (${m.division})`).join(', ')}</p>
              {(entry.status === 'confirmed' || entry.status === 'waiting') && (
                <button type="button" className="button button-danger button-small" onClick={() => withdraw(entry)}>Withdraw</button>
              )}
            </section>
          ))}
        </>
      )}
    </>
  );
}

function TeamCard({ team, user, reload }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const isCaptain = team.captainId === user.id;
  async function run(action, message) {
    setError(null); setSuccess(null);
    try { await action(); setSuccess(message); await reload(); } catch (err) { setError(err); }
  }
  return (
    <section className="card">
      <div className="event-card-head">
        <span className="event-code">{team.eventCode}</span>
        <span className={`badge badge-${team.registrationStatus}`}>{label(team.registrationStatus)}</span>
      </div>
      <h2>{team.name}</h2>
      <ErrorBox error={error} /><SuccessBox message={success} />
      <p><strong>Captain:</strong> {team.captain.name} ({team.captain.email})</p>
      <p><strong>Accepted roster ({team.memberCount}/5):</strong></p>
      <ul>
        {team.members.map((m) => (
          <li key={m.id}>{m.name} — {m.email} — Division {m.division}
            {m.id === team.captainId ? ' (captain)' : ''}
            {isCaptain && !team.locked && m.id !== user.id && (
              <> <button type="button" className="button button-secondary button-small"
                onClick={() => run(() => api(`/api/participant/teams/${team.id}/transfer`, { method: 'POST', body: { memberId: m.id } }), 'Leadership transferred.')}>
                Make captain</button></>
            )}
          </li>
        ))}
      </ul>
      <p><strong>Pending invitations:</strong> {team.pendingInvitations.length === 0 ? 'none' : ''}</p>
      <ul>
        {team.pendingInvitations.map((inv) => (
          <li key={inv.id}>{inv.recipient.email} — invited {inv.createdAtPKT}
            {isCaptain && !team.locked && (
              <> <button type="button" className="button button-secondary button-small"
                onClick={() => run(() => api(`/api/participant/invitations/${inv.id}/revoke`, { method: 'POST' }), 'Invitation revoked.')}>Revoke</button></>
            )}
          </li>
        ))}
      </ul>
      {team.locked && <p className="muted">Roster locked — entry is {team.registrationStatus}.</p>}
      {!team.locked && isCaptain && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => api(`/api/participant/teams/${team.id}/invite`, { method: 'POST', body: { email } }), 'Invitation sent.'); setEmail(''); }}>
          <div className="field">
            <label htmlFor={`invite-${team.id}`}>Invite by email</label>
            <input id={`invite-${team.id}`} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="participant@example.edu" />
          </div>
          <button type="submit" className="button button-secondary button-small">Invite</button>
        </form>
      )}
      <div className="actions">
        {!team.locked && isCaptain && (
          <button type="button" className="button" disabled={team.memberCount < 3}
            title={team.memberCount < 3 ? 'A team entry needs 3 to 5 accepted members' : ''}
            onClick={() => run(() => api(`/api/participant/teams/${team.id}/submit`, { method: 'POST' }), 'Team entry submitted.')}>
            Submit entry ({team.memberCount}/3–5)
          </button>
        )}
        {!team.locked && (
          <button type="button" className="button button-danger button-small"
            onClick={() => run(() => api(`/api/participant/teams/${team.id}/leave`, { method: 'POST' }), 'You left the team.')}>
            Leave team
          </button>
        )}
        <Link className="button button-secondary button-small" to={`/events/${team.eventCode}`}>Event details</Link>
      </div>
    </section>
  );
}

export function MyTeamsPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => api('/api/participant/teams').then(setData).catch(setError), []);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <h1>My Teams</h1>
      <ErrorBox error={error} />
      {data && <p className="muted">Festival clock: {data.festival.clockPKT}. Form a team from an open competition's event page.</p>}
      {data && data.teams.length === 0 && <p className="card empty-state">No teams yet. <Link to="/events">Browse Events</Link></p>}
      {data?.teams.map((team) => <TeamCard key={team.id} team={team} user={user} reload={load} />)}
    </>
  );
}

export function InvitationsPage() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('received');
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const load = useCallback(() => api('/api/participant/invitations').then(setData).catch(setError), []);
  useEffect(() => { load(); }, [load]);
  async function respond(inv, action) {
    setError(null); setSuccess(null);
    try {
      await api(`/api/participant/invitations/${inv.id}/${action}`, { method: 'POST' });
      setSuccess(`Invitation ${action === 'accept' ? 'accepted' : 'declined'}.`);
      await load();
    } catch (err) { setError(err); }
  }
  const list = data ? data[tab] : [];
  return (
    <>
      <h1>Invitations</h1>
      <ErrorBox error={error} /><SuccessBox message={success} />
      <div className="actions" role="tablist">
        <button type="button" className={`button button-small ${tab === 'received' ? '' : 'button-secondary'}`} onClick={() => setTab('received')}>Received</button>
        <button type="button" className={`button button-small ${tab === 'sent' ? '' : 'button-secondary'}`} onClick={() => setTab('sent')}>Sent</button>
      </div>
      {data && list.length === 0 && <p className="card empty-state">No {tab} invitations.</p>}
      {list.map((inv) => (
        <section className="card" key={inv.id}>
          <div className="event-card-head">
            <span className="event-code">{inv.eventCode}</span>
            <span className={`badge badge-${inv.outcome}`}>{label(inv.outcome)}</span>
          </div>
          <p><strong>Team:</strong> {inv.teamName} · <strong>From:</strong> {inv.sender.name} ({inv.sender.email}) ·
            <strong> To:</strong> {inv.recipient.name} ({inv.recipient.email})</p>
          <p className="muted">Invited {inv.createdAtPKT}{inv.resolvedAtPKT ? ` · Resolved ${inv.resolvedAtPKT}` : ''}</p>
          {tab === 'received' && inv.outcome === 'pending' && (
            <div className="actions">
              <button type="button" className="button button-small" onClick={() => respond(inv, 'accept')}>Accept</button>
              <button type="button" className="button button-secondary button-small" onClick={() => respond(inv, 'decline')}>Decline</button>
            </div>
          )}
        </section>
      ))}
    </>
  );
}

export function NotificationsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => api('/api/participant/notifications').then(setData).catch(setError), []);
  useEffect(() => { load(); }, [load]);
  async function markRead(n) {
    try { await api(`/api/participant/notifications/${n.id}/read`, { method: 'POST' }); await load(); }
    catch (err) { setError(err); }
  }
  async function markAll() {
    try { await api('/api/participant/notifications/read-all', { method: 'POST' }); await load(); }
    catch (err) { setError(err); }
  }
  return (
    <>
      <h1>Notifications</h1>
      <ErrorBox error={error} />
      {data && (
        <>
          <p><strong>{data.unreadCount} unread</strong>
            {data.unreadCount > 0 && <> <button type="button" className="button button-secondary button-small" onClick={markAll}>Mark all as read</button></>}
          </p>
          {data.notifications.length === 0 && <p className="card empty-state">No notifications yet.</p>}
          {data.notifications.map((n) => (
            <section className={`card ${n.read ? '' : 'unread'}`} key={n.id}>
              <div className="event-card-head">
                <span className="event-code">{n.eventCode || ''}</span>
                <span className="muted">{n.createdAtPKT}</span>
              </div>
              <p>{n.message}</p>
              <p className="muted">{label(n.action)}{n.refLabel ? ` · ${n.refLabel}` : ''} · {n.read ? 'Read' : 'Unread'}</p>
              {!n.read && <button type="button" className="button button-secondary button-small" onClick={() => markRead(n)}>Mark as read</button>}
            </section>
          ))}
        </>
      )}
    </>
  );
}
