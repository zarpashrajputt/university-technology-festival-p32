import { Link, Route, Routes } from 'react-router-dom';
import { Layout, ProtectedRoute } from './components';
import { EventDetailsPage, EventsPage, HomePage } from './pages/public';
import { RegisterPage, SignInPage } from './pages/authPages';
import { MyProfilePage, ParticipantDashboardPage } from './pages/participant';
import { ManageEventsPage, OrganizerDashboardPage } from './pages/organizer';
import { AdminDashboardPage, UsersPage } from './pages/admin';
import { InvitationsPage, MyEntriesPage, MyTeamsPage, NotificationsPage } from './pages/registration';

function NotFoundPage() {
  return (
    <section className="card">
      <h1>Page Not Found</h1>
      <p className="muted">That page does not exist.</p>
      <p>
        <Link to="/">Go to Home</Link>
      </p>
    </section>
  );
}

/**
 * The 11 views, each directly URL-accessible. Refresh preserves the current
 * view because the SPA fallback (vercel.json / public/_redirects) serves
 * index.html for every route and React Router restores the view from the URL.
 */
export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/events/:code" element={<EventDetailsPage />} />
        <Route path="/sign-in" element={<SignInPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/participant"
          element={
            <ProtectedRoute roles={['participant']}>
              <ParticipantDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute roles={['participant']}>
              <MyProfilePage />
            </ProtectedRoute>
          }
        />
        {[['/my-entries', MyEntriesPage], ['/my-teams', MyTeamsPage], ['/invitations', InvitationsPage], ['/notifications', NotificationsPage]].map(([path, Page]) => (
          <Route key={path} path={path} element={<ProtectedRoute roles={['participant']}><Page /></ProtectedRoute>} />
        ))}
        <Route
          path="/organizer"
          element={
            <ProtectedRoute roles={['organizer']}>
              <OrganizerDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/organizer/events"
          element={
            <ProtectedRoute roles={['organizer']}>
              <ManageEventsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/users"
          element={
            <ProtectedRoute roles={['admin']}>
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  );
}
