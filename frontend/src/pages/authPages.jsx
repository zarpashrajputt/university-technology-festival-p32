import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { homePathForRole, useAuth } from '../auth';
import { ErrorBox } from '../components';

/* View 4 — Sign In */
export function SignInPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await signIn(email, password);
      const from = location.state?.from;
      navigate(from && from !== '/sign-in' ? from : homePathForRole(user.role), { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Sign In</h1>
      <form className="card form-card" onSubmit={handleSubmit}>
        <ErrorBox error={error} />
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button type="button" className="button button-secondary button-small" onClick={() => setShowPassword((v) => !v)}>
          {showPassword ? 'Hide password' : 'Show password'}
        </button>
        <button type="submit" className="button" disabled={busy}>
          Sign In
        </button>
        <p className="muted">
          New participant? <Link to="/register">Register</Link>
        </p>
      </form>
    </>
  );
}

/* View 5 — Register (participants only) */
export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    university: '',
    division: 'A',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await register(form);
      navigate('/participant', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Register</h1>
      <form className="card form-card" onSubmit={handleSubmit}>
        <ErrorBox error={error} />
        <div className="field">
          <label htmlFor="name">Name</label>
          <input
            id="name"
            autoComplete="name"
            required
            value={form.name}
            onChange={(e) => update('name', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={form.email}
            onChange={(e) => update('email', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={form.password}
            onChange={(e) => update('password', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="university">University</label>
          <input
            id="university"
            required
            value={form.university}
            onChange={(e) => update('university', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="division">Division</label>
          <select
            id="division"
            value={form.division}
            onChange={(e) => update('division', e.target.value)}
          >
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
        </div>
        <button type="submit" className="button" disabled={busy}>
          Register
        </button>
        <p className="muted">
          Already registered? <Link to="/sign-in">Sign In</Link>
        </p>
      </form>
    </>
  );
}
