import { NavLink } from 'react-router-dom';

export default function AdminNav() {
  return (
    <nav className="admin-tabs" aria-label="Administration">
      <NavLink to="/admin/grants">Grant applications</NavLink>
      <NavLink to="/admin/awards">Awards &amp; voters</NavLink>
      <NavLink to="/admin/guests">Guests &amp; tickets</NavLink>
      <NavLink to="/admin/checkin">Door check-in</NavLink>
    </nav>
  );
}
