import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { CountsGrid, ErrorBox, SuccessBox, pktToInputValue } from '../components';

/* View 10 — Admin Dashboard */
export function AdminDashboardPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState({ title: '', firstDate: '', clock: '' });
  const [advanceTo, setAdvanceTo] = useState('');

  const load = useCallback(async () => {
    const result = await api('/api/admin/dashboard');
    setData(result);
    setConfig({
      title: result.festival.title,
      firstDate: result.festival.firstDate,
      clock: pktToInputValue(result.festival.clockPKT),
    });
    return result;
  }, []);

  useEffect(() => {
    load().catch(setError);
  }, [load]);

  async function run(action, successMessage) {
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      await action();
      await load();
      setSuccess(successMessage);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Admin Dashboard</h1>
      <ErrorBox error={error} />
      <SuccessBox message={success} />
      {data && (
        <>
          <section className="card">
            <dl className="details">
              <div>
                <dt>Profile ID</dt>
                <dd>{data.festival.profileId}</dd>
              </div>
              <div>
                <dt>Festival dates</dt>
                <dd>{data.festival.festivalDates.join(', ')}</dd>
              </div>
              <div>
                <dt>Festival clock</dt>
                <dd>{data.clockPKT}</dd>
              </div>
              <div>
                <dt>Festival dates locked</dt>
                <dd>{data.festival.datesLocked ? 'Yes' : 'No'}</dd>
              </div>
            </dl>

            <h2>Accounts by role</h2>
            <div className="counts">
              {[
                ['Participant', data.accountTotals.participant],
                ['Organizer', data.accountTotals.organizer],
                ['Judge', data.accountTotals.judge],
                ['Admin', data.accountTotals.admin],
                ['Total', data.accountTotals.total],
              ].map(([label, value]) => (
                <div className="count-card" key={label}>
                  <span className="count-value">{value}</span>
                  <span className="count-label">{label}</span>
                </div>
              ))}
            </div>

            <h2>Events by state</h2>
            <CountsGrid counts={data.eventTotals} />
          </section>

          <section className="card">
            <h2>Configure festival</h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                run(
                  () => api('/api/admin/festival', { method: 'PATCH', body: config }),
                  'Festival configuration saved.'
                );
              }}
            >
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="festival-title">Festival title</label>
                  <input
                    id="festival-title"
                    required
                    value={config.title}
                    onChange={(e) => setConfig({ ...config, title: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="first-date">First festival date</label>
                  <input
                    id="first-date"
                    type="date"
                    required
                    value={config.firstDate}
                    onChange={(e) => setConfig({ ...config, firstDate: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="festival-clock">Festival clock (PKT)</label>
                  <input
                    id="festival-clock"
                    type="datetime-local"
                    required
                    value={config.clock}
                    onChange={(e) => setConfig({ ...config, clock: e.target.value })}
                  />
                </div>
              </div>
              <button type="submit" className="button" disabled={busy}>
                Save
              </button>
            </form>
          </section>

          <section className="card">
            <h2>Advance Clock</h2>
            <p className="muted">
              Current festival clock: {data.clockPKT}. The clock can only advance to a strictly
              later date-time.
            </p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                run(
                  () =>
                    api('/api/admin/festival/advance-clock', {
                      method: 'POST',
                      body: { clock: advanceTo },
                    }),
                  'Festival clock advanced.'
                );
              }}
            >
              <div className="field">
                <label htmlFor="advance-clock">New festival clock (PKT)</label>
                <input
                  id="advance-clock"
                  type="datetime-local"
                  required
                  value={advanceTo}
                  onChange={(e) => setAdvanceTo(e.target.value)}
                />
              </div>
              <button type="submit" className="button" disabled={busy}>
                Advance Clock
              </button>
            </form>
          </section>
        </>
      )}
    </>
  );
}

/* View 11 — Users */
export function UsersPage() {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'organizer',
    university: '',
  });

  const load = useCallback(async (term, roleFilter) => {
    const query = new URLSearchParams({ search: term.trim(), role: roleFilter });
    const result = await api(`/api/admin/users?${query.toString()}`);
    setData(result);
  }, []);

  useEffect(() => {
    load('', 'all').catch(setError);
  }, [load]);

  async function handleCreate(event) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const payload = { ...form };
      if (!payload.university.trim()) delete payload.university;
      await api('/api/admin/users', { method: 'POST', body: payload });
      setSuccess(`User ${form.email} created as ${form.role}.`);
      setForm({ name: '', email: '', password: '', role: 'organizer', university: '' });
      await load(search, role);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Users</h1>
      <ErrorBox error={error} />
      <SuccessBox message={success} />

      <section className="card">
        <h2>Create User</h2>
        <form onSubmit={handleCreate}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="user-name">Name</label>
              <input
                id="user-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="user-email">Email</label>
              <input
                id="user-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="user-password">Password</label>
              <input
                id="user-password"
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="user-role">Role</label>
              <select
                id="user-role"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="organizer">Organizer</option>
                <option value="judge">Judge</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="user-university">University</label>
              <input
                id="user-university"
                value={form.university}
                onChange={(e) => setForm({ ...form, university: e.target.value })}
              />
            </div>
          </div>
          <button type="submit" className="button" disabled={busy}>
            Create User
          </button>
        </form>
      </section>

      <section className="card">
        <div className="filters">
          <div className="field">
            <label htmlFor="user-search">Search by name or email</label>
            <input
              id="user-search"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                load(e.target.value, role).catch(setError);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="role-filter">Role</label>
            <select
              id="role-filter"
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                load(search, e.target.value).catch(setError);
              }}
            >
              <option value="all">All roles</option>
              <option value="participant">Participant</option>
              <option value="organizer">Organizer</option>
              <option value="judge">Judge</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </div>

        {data && (
          <>
            <p className="result-count">
              {data.total} {data.total === 1 ? 'user' : 'users'} found
            </p>
            {data.users.length === 0 ? (
              <p className="empty-state">No users found.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>University</th>
                      <th>Division</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.users.map((user) => (
                      <tr key={user.id}>
                        <td>{user.name}</td>
                        <td>{user.email}</td>
                        <td>{user.role}</td>
                        <td>{user.university || '—'}</td>
                        <td>{user.division || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
