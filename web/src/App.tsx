import { CalendarHeart, Flame, HandCoins, Heart, LayoutGrid, Mail, Route as RouteIcon, Trophy, Users } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext';
import { Logo } from './components/Logo';
import { JourneyProvider, useJourney } from './JourneyContext';
import AdminGrants, { AdminGrantDetailPage } from './pages/AdminGrants';
import AuthPage from './pages/AuthPage';
import Board from './pages/Board';
import Community from './pages/Community';
import Events from './pages/Events';
import AdminAwards from './pages/AdminAwards';
import Grant from './pages/Grant';
import Gratitude from './pages/Gratitude';
import Journey from './pages/Journey';
import Vote from './pages/Vote';
import Ticket, { FindTicket } from './pages/Ticket';
import AdminGuests from './pages/AdminGuests';
import CheckIn from './pages/CheckIn';
import Postcard from './pages/Postcard';
import Settings from './pages/Settings';
import VisionPage from './pages/VisionPage';
import { DINNER_PATHS, EVENT_AREA, rememberReturnTo } from './returnTo';
import { ToastProvider } from './Toast';

const NAV = [
  { to: '/', label: 'My board', icon: LayoutGrid, end: true },
  { to: '/journey', label: 'Journey', icon: RouteIcon },
  { to: '/gratitude', label: 'Gratitude', icon: Heart },
  { to: '/community', label: 'Community', icon: Users },
  { to: '/events', label: 'Events', icon: CalendarHeart },
  { to: '/postcard', label: 'Postcard', icon: Mail },
] as const;

/** Phone tab bar: five fits comfortably, so the printable postcard lives only in the top bar and Settings. */
const TABS = NAV.filter((n) => n.to !== '/postcard');

/** On the Dinner & Awards pages the menu is about the event, with a way back to the Vision Board. */
const DINNER_NAV = [
  { to: '/events', label: 'The Night', icon: CalendarHeart, end: true },
  { to: '/vote', label: 'Vote', icon: Trophy },
  { to: '/grants', label: 'Grant', icon: HandCoins },
  { to: '/', label: 'My Vision Board', icon: LayoutGrid, end: true },
] as const;

function Frame() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.body.classList.toggle('theme-dinner', DINNER_PATHS.test(pathname));
    return () => document.body.classList.remove('theme-dinner');
  }, [pathname]);
  const dinner = EVENT_AREA.test(pathname);
  const nav = dinner ? DINNER_NAV : NAV;
  const tabs = dinner ? DINNER_NAV : TABS;
  const { session, signOut } = useAuth();
  const { journey, me } = useJourney();
  const initial = (session?.name ?? '?').trim().charAt(0).toUpperCase();

  return (
    <>
      <header className="topbar no-print">
        <NavLink to={dinner ? '/events' : '/'} className="brand" aria-label={dinner ? 'Evincers Dinner and Awards Night' : 'Evincers Vision Board home'}>
          <Logo sub={dinner ? 'Dinner & Awards' : 'Vision Board'} />
        </NavLink>
        <nav className="main-nav" aria-label="Main">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={'end' in item}>
              {item.label}
            </NavLink>
          ))}
          {me?.isAdmin && <NavLink to="/admin/grants">Review</NavLink>}
        </nav>
        <div className="who">
          {journey && journey.streakWeeks > 0 && (
            <span className="streak" title={`${journey.streakWeeks}-week streak`}>
              <Flame size={16} aria-hidden /> {journey.streakWeeks}
            </span>
          )}
          <NavLink to="/settings" className="avatar" title="Settings" aria-label="Settings">
            {initial}
          </NavLink>
          <button className="btn ghost sm" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <main className="page">
        <Outlet />
      </main>

      <footer className="foot no-print">
        {dinner ? (
          <>
            <span className="script">Glow Up</span>
            <span className="muted">Evincers · RCCG Rhema Chapel · Dinner &amp; Awards Night · 20 December 2026</span>
          </>
        ) : (
          <>
            <span className="script">Dream it. Plan it. Live it.</span>
            <span className="muted">“Write the vision and make it plain…” — Habakkuk 2:2</span>
          </>
        )}
      </footer>

      <nav className="tabbar no-print" aria-label="Main" style={{ ['--tabs' as string]: tabs.length }}>
        {tabs.map((item) => (
          <NavLink key={item.to} to={item.to} end={'end' in item}>
            <item.icon size={22} aria-hidden />
            <span>{item.label.replace('My ', '')}</span>
          </NavLink>
        ))}
      </nav>
    </>
  );
}

/** The voting page is open to everyone: a lighter event frame with no member menu and no sign-in. */
function PublicFrame({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  useEffect(() => {
    document.body.classList.add('theme-dinner');
    return () => document.body.classList.remove('theme-dinner');
  }, []);
  return (
    <>
      <header className="topbar no-print">
        <NavLink to="/vote" className="brand" aria-label="Evincers Dinner and Awards Night">
          <Logo sub="Dinner & Awards" />
        </NavLink>
        <div className="who">
          <NavLink to={session ? '/' : '/login'} className="btn ghost sm">{session ? 'My Vision Board' : 'Sign in'}</NavLink>
        </div>
      </header>
      <main className="page">{children}</main>
      <footer className="foot no-print">
        <span className="script">Glow Up</span>
        <span className="muted">Evincers · RCCG Rhema Chapel · Dinner &amp; Awards Night · 20 December 2026</span>
      </footer>
    </>
  );
}

function Shell() {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="center muted">Loading…</div>;
  if (!session) {
    // Keep the page they asked for (e.g. a shared /vote link) so they land there after signing in.
    rememberReturnTo(location.pathname + location.search);
    return <Navigate to="/login" replace />;
  }
  return (
    <JourneyProvider>
      <Frame />
    </JourneyProvider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AuthPage />} />
            <Route path="/vote" element={<PublicFrame><Vote /></PublicFrame>} />
            <Route path="/ticket" element={<PublicFrame><FindTicket /></PublicFrame>} />
            <Route path="/ticket/:code" element={<PublicFrame><Ticket /></PublicFrame>} />
            <Route element={<Shell />}>
              <Route index element={<Board />} />
              <Route path="vision/:id" element={<VisionPage />} />
              <Route path="journey" element={<Journey />} />
              <Route path="gratitude" element={<Gratitude />} />
              <Route path="community" element={<Community />} />
              <Route path="events" element={<Events />} />
              <Route path="grants" element={<Grant />} />
              <Route path="admin/awards" element={<AdminAwards />} />
              <Route path="admin/guests" element={<AdminGuests />} />
              <Route path="admin/checkin" element={<CheckIn />} />
              <Route path="admin/grants" element={<AdminGrants />} />
              <Route path="admin/grants/:userId" element={<AdminGrantDetailPage />} />
              <Route path="postcard" element={<Postcard />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
