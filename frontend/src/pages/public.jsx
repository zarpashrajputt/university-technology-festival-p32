import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { ErrorBox, EventSummary, StateBadge, SuccessBox } from '../components';

/* View 1 — Home */
export function HomePage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/api/festival').then(setData).catch(setError);
  }, []);

  return (
    <>
      <section className="card hero">
        <h1>{data?.festival.title || 'University Technology Festival'}</h1>
        <p className="tagline">Innovate · Participate · Excel</p>
        <ErrorBox error={error} />
        {data && (
          <>
            <p className="festival-dates">
              Festival dates: {data.festival.festivalDates.join(', ')} (3 days)
            </p>
            <dl className="details">
              <div>
                <dt>Profile ID</dt>
                <dd>{data.festival.profileId}</dd>
              </div>
              <div>
                <dt>Festival clock</dt>
                <dd>{data.festival.clockPKT}</dd>
              </div>
              <div>
                <dt>Total published events</dt>
                <dd>{data.totalPublishedEvents}</dd>
              </div>
            </dl>
          </>
        )}
        {user?.role === 'judge' && (
          <p className="success">
            Signed in as {user.name} ({user.email}) — Judge. Judges can view their identity only.
          </p>
        )}
        <div className="actions">
          <Link className="button" to="/events">
            Browse Events
          </Link>
          {!user && (
            <>
              <Link className="button button-secondary" to="/register">
                Register
              </Link>
              <Link className="button button-secondary" to="/sign-in">
                Sign In
              </Link>
            </>
          )}
        </div>
      </section>

      <h2>Next events closing</h2>
      {data && data.nextEvents.length === 0 && (
        <p className="card empty-state">No published events close after the current festival clock.</p>
      )}
      <div className="grid">
        {data?.nextEvents.map((event) => <EventSummary key={event.code} event={event} />)}
      </div>
    </>
  );
}

/* View 2 — Events */
export function EventsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const search = searchParams.get('search') || '';
  const format = searchParams.get('format') || 'all';
  const state = searchParams.get('state') || 'all';
  const sort = searchParams.get('sort') || 'default';
  const page = Number(searchParams.get('page') || '1');

  useEffect(() => {
    const query = new URLSearchParams({ search, format, state, sort, page: String(page) });
    api(`/api/events?${query.toString()}`).then(setData).catch(setError);
  }, [search, format, state, sort, page]);

  // Any filter/sort change resets to page 1.
  function updateFilter(key, value) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    next.set('page', '1');
    setSearchParams(next);
  }

  function goToPage(nextPage) {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(nextPage));
    setSearchParams(next);
  }

  function clearFilters() {
    setSearchParams(new URLSearchParams());
  }

  return (
    <>
      <h1>Events</h1>
      <section className="card">
        <div className="filters">
          <div className="field">
            <label htmlFor="search">Search by title</label>
            <input
              id="search"
              type="search"
              value={search}
              placeholder="Event title"
              onChange={(e) => updateFilter('search', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="format">Format</label>
            <select id="format" value={format} onChange={(e) => updateFilter('format', e.target.value)}>
              <option value="all">All formats</option>
              <option value="Workshop">Workshop</option>
              <option value="Competition">Competition</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="state">State</label>
            <select id="state" value={state} onChange={(e) => updateFilter('state', e.target.value)}>
              <option value="all">All states</option>
              <option value="Upcoming">Upcoming</option>
              <option value="Open">Open</option>
              <option value="Closed">Closed</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="sort">Sort</label>
            <select id="sort" value={sort} onChange={(e) => updateFilter('sort', e.target.value)}>
              <option value="default">Default</option>
              <option value="fee-asc">Fee ascending</option>
              <option value="fee-desc">Fee descending</option>
              <option value="closing-asc">Closing ascending</option>
              <option value="closing-desc">Closing descending</option>
            </select>
          </div>
          <div className="field">
            <button type="button" className="button button-secondary" onClick={clearFilters}>
              Clear Filters
            </button>
          </div>
        </div>
      </section>

      <ErrorBox error={error} />
      {data && (
        <>
          <p className="result-count">
            {data.total} {data.total === 1 ? 'result' : 'results'} found
          </p>
          {data.events.length === 0 ? (
            <p className="card empty-state">No events found. Try clearing the filters.</p>
          ) : (
            <div className="grid">
              {data.events.map((event) => (
                <EventSummary key={event.code} event={event} />
              ))}
            </div>
          )}
          <div className="pagination">
            <button
              type="button"
              className="button button-secondary button-small"
              disabled={page <= 1}
              onClick={() => goToPage(page - 1)}
            >
              Previous
            </button>
            <span>
              Page {data.page} of {data.totalPages}
            </span>
            <button
              type="button"
              className="button button-secondary button-small"
              disabled={page >= data.totalPages}
              onClick={() => goToPage(page + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </>
  );
}

/* View 3 — Event Details */
export function EventDetailsPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [teamName, setTeamName] = useState('');

  const load = () => api(`/api/events/${encodeURIComponent(code)}`).then(setData).catch(setError);
  useEffect(() => { load(); }, [code]); // eslint-disable-line
  async function run(action, message) {
    setActionError(null); setSuccess(null);
    try { await action(); setSuccess(message); await load(); } catch (err) { setActionError(err); }
  }

  if (error) {
    return (
      <>
        <h1>Event Details</h1>
        <ErrorBox error={error} />
        <p>
          <Link to="/events">Back to Events</Link>
        </p>
      </>
    );
  }
  if (!data) return <p className="muted">Loading…</p>;

  const { event, festival } = data;
  return (
    <>
      <h1>Event Details</h1>
      <section className="card">
        <div className="event-card-head">
          <span className="event-code">{event.code}</span>
          <StateBadge state={event.state} />
        </div>
        <h2>{event.title}</h2>
        <p>{event.description}</p>
        <dl className="details">
          <div>
            <dt>Code</dt>
            <dd>{event.code}</dd>
          </div>
          <div>
            <dt>Format</dt>
            <dd>{event.format}</dd>
          </div>
          <div>
            <dt>Capacity</dt>
            <dd>{event.capacity}</dd>
          </div>
          <div>
            <dt>Fee</dt>
            <dd>PKR {event.fee}</dd>
          </div>
          <div>
            <dt>Opening time</dt>
            <dd>{event.openingAtPKT}</dd>
          </div>
          <div>
            <dt>Closing time</dt>
            <dd>{event.closingAtPKT}</dd>
          </div>
          <div>
            <dt>Organizer</dt>
            <dd>{event.organizerName}</dd>
          </div>
          <div>
            <dt>Registration state</dt>
            <dd>{event.registrationState}</dd>
          </div>
          <div>
            <dt>Publication status</dt>
            <dd>{event.publicationStatus}</dd>
          </div>
          <div>
            <dt>Festival clock</dt>
            <dd>{festival.clockPKT}</dd>
          </div>
          {event.vacancies !== undefined && (
            <>
              <div><dt>Occupancy</dt><dd>{event.occupancy} of {event.capacity}</dd></div>
              <div><dt>Vacancies</dt><dd>{event.vacancies}</dd></div>
              <div><dt>Waiting queue</dt><dd>{event.queueSize}</dd></div>
              {event.myStatus && <div><dt>My status</dt><dd>{event.myStatus}</dd></div>}
            </>
          )}
        </dl>
        <ErrorBox error={actionError} /><SuccessBox message={success} />
        {user?.role === 'participant' && event.state === 'Open' && event.format === 'Workshop' && (!event.myStatus || event.myStatus === 'Not entered') && (
          <div className="actions">
            <button type="button" className="button" onClick={() => run(
              () => api(`/api/participant/events/${event.code}/entry`, { method: 'POST' }),
              event.vacancies > 0 ? 'Place requested.' : 'Joined the waiting list.')}>
              {event.vacancies > 0 ? 'Request a place' : 'Join waiting list'}
            </button>
          </div>
        )}
        {user?.role === 'participant' && event.state === 'Open' && event.format === 'Competition' && !event.myTeamId && (
          <form onSubmit={(e) => { e.preventDefault(); run(
            () => api('/api/participant/teams', { method: 'POST', body: { eventCode: event.code, name: teamName } }),
            'Team formed. Invite members from My Teams.'); }}>
            <div className="field">
              <label htmlFor="team-name">Team name</label>
              <input id="team-name" required value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Team name" />
            </div>
            <button type="submit" className="button">Form a team</button>
          </form>
        )}
        {user?.role === 'participant' && event.myTeamId && (
          <div className="actions"><Link className="button" to="/my-teams">My team: {event.myTeamName}</Link></div>
        )}
        {user?.role === 'participant' && event.canWithdraw && event.myEntryId && (
          <div className="actions">
            <button type="button" className="button button-danger" onClick={() => run(
              () => api(`/api/participant/entries/${event.myEntryId}/withdraw`, { method: 'POST', body: {} }),
              'Entry withdrawn.')}>Withdraw my entry</button>
          </div>
        )}
        <div className="actions">
          {event.state === 'Open' && !user && (
            <Link className="button" to="/register">Register</Link>
          )}
          <Link className="button button-secondary" to="/events">Back to Events</Link>
        </div>
      </section>
    </>
  );
}
