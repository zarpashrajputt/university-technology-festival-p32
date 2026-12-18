import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { CountsGrid, ErrorBox, StateBadge, SuccessBox, pktToInputValue } from '../components';

/* View 8 — Organizer Dashboard */
export function OrganizerDashboardPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/api/organizer/dashboard').then(setData).catch(setError);
  }, []);

  return (
    <>
      <h1>Organizer Dashboard</h1>
      <ErrorBox error={error} />
      {data && (
        <section className="card">
          <dl className="details">
            <div>
              <dt>Festival</dt>
              <dd>{data.festival.title}</dd>
            </div>
            <div>
              <dt>Festival clock</dt>
              <dd>{data.clockPKT}</dd>
            </div>
          </dl>
          <h2>Your events by state</h2>
          <CountsGrid counts={data.counts} />
          <h2>Recent events</h2>
          {data.recentEvents?.length ? (
            <div className="table-wrap"><table>
              <thead><tr><th>Code</th><th>Title</th><th>Format</th><th>State</th><th>Entries</th></tr></thead>
              <tbody>{data.recentEvents.map((e) => (
                <tr key={e.code}><td>{e.code}</td><td><Link to={`/events/${e.code}`}>{e.title}</Link></td><td>{e.format}</td><td><StateBadge state={e.state} /></td>
                <td><Link className="button button-secondary button-small" to={`/organizer/events#entries-${e.code}`}>View entries</Link></td></tr>
              ))}</tbody>
            </table></div>
          ) : <p className="muted">No events yet.</p>}
          <div className="actions">
            <Link className="button" to="/organizer/events">Manage Events</Link>
            <Link className="button button-secondary" to="/organizer/events?create=1">Create Event</Link>
          </div>
        </section>
      )}
    </>
  );
}

const emptyForm = {
  code: '',
  title: '',
  description: '',
  format: 'Workshop',
  capacity: 10,
  fee: 0,
  openingAt: '',
  closingAt: '',
};

function EventForm({ initial, editing, locked = false, onSubmit, onCancel, busy }) {
  const [form, setForm] = useState(initial);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    onSubmit({
      ...form,
      capacity: Number(form.capacity),
      fee: Number(form.fee),
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="code">Code</label>
          <input
            id="code"
            required
            disabled={editing}
            placeholder="TECH101"
            value={form.code}
            onChange={(e) => update('code', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="title">Title</label>
          <input
            id="title"
            required
            value={form.title}
            onChange={(e) => update('title', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="format">Format</label>
          <select id="format" disabled={locked} value={form.format} onChange={(e) => update('format', e.target.value)}>
            <option value="Workshop">Workshop</option>
            <option value="Competition">Competition</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="capacity">Capacity</label>
          <input
            id="capacity"
            disabled={locked}
            type="number"
            min="1"
            max="22"
            step="1"
            required
            value={form.capacity}
            onChange={(e) => update('capacity', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="fee">Fee (PKR)</label>
          <input
            id="fee"
            disabled={locked}
            type="number"
            min="0"
            max="6500"
            step="1"
            required
            value={form.fee}
            onChange={(e) => update('fee', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="openingAt">Opening time (PKT)</label>
          <input
            id="openingAt"
            disabled={locked}
            type="datetime-local"
            required
            value={form.openingAt}
            onChange={(e) => update('openingAt', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="closingAt">Closing time (PKT)</label>
          <input
            id="closingAt"
            disabled={locked}
            type="datetime-local"
            required
            value={form.closingAt}
            onChange={(e) => update('closingAt', e.target.value)}
          />
        </div>
      </div>
      {locked && (
        <p className="muted">
          This published event has opened, so only Title and Description can be changed.
        </p>
      )}
      <div className="field">
        <label htmlFor="description">Description</label>
        <textarea
          id="description"
          required
          value={form.description}
          onChange={(e) => update('description', e.target.value)}
        />
      </div>
      <div className="actions">
        <button type="submit" className="button" disabled={busy}>
          {editing ? 'Save' : 'Create Event'}
        </button>
        <button type="button" className="button button-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}


function EntriesInspection({ event }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [reason, setReason] = useState('');
  const load = useCallback(() => api(`/api/organizer/events/${event.code}/entries`).then(setData).catch(setError), [event.code]);
  useEffect(() => { load(); }, [load]);
  async function withdraw(entry) {
    setError(null); setSuccess(null);
    try {
      await api(`/api/organizer/events/${event.code}/entries/${entry.id}/withdraw`, { method: 'POST', body: { reason } });
      setSuccess(`Entry withdrawn for ${event.code}.`); setReason(''); await load();
    } catch (err) { setError(err); }
  }
  const row = (entry, extra) => (
    <tr key={entry.id}>
      <td>{extra || ''}</td><td>{entry.teamName || entry.roster[0]?.name}</td>
      <td>{entry.roster.map((m) => `${m.name} (${m.division})`).join(', ')}</td>
      <td>{entry.division}</td><td>{entry.statusLabel}</td>
      <td>{entry.blocked ? `Blocked by ${entry.blockingMembers.map((m) => m.name).join(', ')}` : '—'}</td>
      <td>{(entry.status === 'confirmed' || entry.status === 'waiting') && (
        <button type="button" className="button button-danger button-small" onClick={() => withdraw(entry)}>Withdraw</button>)}</td>
    </tr>
  );
  return (
    <div id={`entries-${event.code}`}>
      <h4>Entries inspection — {event.code}: capacity {event.capacity}, occupancy {data?.occupancy ?? event.occupancy ?? 0},
        vacancies {data?.vacancies ?? event.vacancies ?? 0}, queue {data?.queueSize ?? event.queueSize ?? 0}</h4>
      <ErrorBox error={error} /><SuccessBox message={success} />
      <div className="field">
        <label htmlFor={`reason-${event.code}`}>Withdrawal reason (required for owner withdrawal)</label>
        <input id={`reason-${event.code}`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" />
      </div>
      {data && (data.confirmed.length + data.waiting.length === 0
        ? <p className="muted">No active entries.</p>
        : (
          <div className="table-wrap"><table>
            <thead><tr><th>#</th><th>Entry</th><th>Roster</th><th>Division</th><th>Status</th><th>Blocking</th><th>Actions</th></tr></thead>
            <tbody>
              {data.confirmed.map((e) => row(e))}
              {data.waiting.map((e) => row(e, e.queuePosition))}
            </tbody>
          </table></div>
        ))}
    </div>
  );
}

/* View 9 — Manage Events */
export function ManageEventsPage() {
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [searchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(searchParams.get('create') === '1');
  const [editingCode, setEditingCode] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (term) => {
    const query = term.trim() ? `?search=${encodeURIComponent(term.trim())}` : '';
    const result = await api(`/api/organizer/events${query}`);
    setData(result);
  }, []);

  useEffect(() => {
    load('').catch(setError);
  }, [load]);

  // "View entries" links land on that event's inspection section.
  useEffect(() => {
    if (data && window.location.hash.startsWith('#entries-')) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    }
  }, [data]);

  async function run(action, successMessage) {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      await action();
      await load(search);
      setSuccess(successMessage);
      setShowCreate(false);
      setEditingCode(null);
    } catch (err) {
      // Rejection reason from the backend; stored data is unchanged.
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Manage Events</h1>
      {data && <p className="muted">Festival clock: {data.festival.clockPKT}</p>}
      <ErrorBox error={error} />
      <SuccessBox message={success} />

      <section className="card">
        <div className="filters">
          <div className="field">
            <label htmlFor="own-search">Search by title or code</label>
            <input
              id="own-search"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                load(e.target.value).catch(setError);
              }}
            />
          </div>
          <div className="field">
            <button
              type="button"
              className="button"
              onClick={() => {
                setShowCreate((value) => !value);
                setEditingCode(null);
              }}
            >
              Create Event
            </button>
          </div>
        </div>
        {showCreate && (
          <>
            <h2>Create Event</h2>
            <EventForm
              initial={emptyForm}
              editing={false}
              busy={busy}
              onCancel={() => setShowCreate(false)}
              onSubmit={(payload) =>
                run(
                  () => api('/api/organizer/events', { method: 'POST', body: payload }),
                  `Event ${payload.code} created as Draft.`
                )
              }
            />
          </>
        )}
      </section>

      {data && data.events.length === 0 && (
        <p className="card empty-state">No events found. Create your first event above.</p>
      )}

      {data && data.events.length > 0 && (
        <section className="card table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Title</th><th>Format</th><th>State</th><th>Actions</th></tr></thead>
            <tbody>{data.events.map((e) => (
              <tr key={e.code}><td>{e.code}</td><td>{e.title}</td><td>{e.format}</td><td><StateBadge state={e.state} /></td>
              <td><div className="row-actions">
                <a className="button button-secondary button-small" href={`#entries-${e.code}`}>View entries</a>
                <button type="button" className="button button-secondary button-small" onClick={() => { setEditingCode(e.code); setShowCreate(false); }}>Edit</button>
                {e.publicationStatus === 'Draft' ? (
                  <button type="button" className="button button-small" disabled={busy || (data.festival.clock && new Date(e.openingAt) <= new Date(data.festival.clock))} title={data.festival.clock && new Date(e.openingAt) <= new Date(data.festival.clock) ? 'Opening time has passed, so this event can no longer be published.' : ''} onClick={() => run(() => api(`/api/organizer/events/${e.code}/publish`, { method: 'POST' }), `Event ${e.code} published.`)}>Publish</button>
                ) : (
                  <button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => run(() => api(`/api/organizer/events/${e.code}/unpublish`, { method: 'POST' }), `Event ${e.code} unpublished.`)}>Unpublish</button>
                )}
              </div></td></tr>
            ))}</tbody>
          </table>
        </section>
      )}

      {data?.events.map((event) => (
        <section className="card" key={event.code}>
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
              <dt>Capacity</dt>
              <dd>{event.capacity}</dd>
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
              <dt>Publication status</dt>
              <dd>{event.publicationStatus}</dd>
            </div>
          </dl>

          <EntriesInspection event={event} />
          {editingCode === event.code ? (
            <EventForm
              initial={{
                code: event.code,
                title: event.title,
                description: event.description,
                format: event.format,
                capacity: event.capacity,
                fee: event.fee,
                openingAt: pktToInputValue(event.openingAtPKT),
                closingAt: pktToInputValue(event.closingAtPKT),
              }}
              editing
              locked={event.publicationStatus === 'Published' && event.state !== 'Upcoming'}
              busy={busy}
              onCancel={() => setEditingCode(null)}
              onSubmit={(payload) =>
                run(
                  () =>
                    api(`/api/organizer/events/${event.code}`, {
                      method: 'PATCH',
                      body: payload,
                    }),
                  `Event ${event.code} saved.`
                )
              }
            />
          ) : (
            <div className="row-actions">
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={() => {
                  setEditingCode(event.code);
                  setShowCreate(false);
                }}
              >
                Edit
              </button>
              {event.publicationStatus === 'Draft' ? (
                <button
                  type="button"
                  className="button button-small"
                  disabled={busy || (data.festival.clock && new Date(event.openingAt) <= new Date(data.festival.clock))}
                  title={data.festival.clock && new Date(event.openingAt) <= new Date(data.festival.clock) ? 'Opening time has passed, so this event can no longer be published.' : ''}
                  onClick={() =>
                    run(
                      () => api(`/api/organizer/events/${event.code}/publish`, { method: 'POST' }),
                      `Event ${event.code} published.`
                    )
                  }
                >
                  Publish
                </button>
              ) : (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => api(`/api/organizer/events/${event.code}/unpublish`, { method: 'POST' }),
                      `Event ${event.code} unpublished.`
                    )
                  }
                >
                  Unpublish
                </button>
              )}
            </div>
          )}
        </section>
      ))}
    </>
  );
}
