import { NavLink } from 'react-router-dom';

export default function AdminNav() {
  return (
    <nav className="admin-tabs" aria-label="Administration">
      <NavLink to="/admin/grants">Grant applications</NavLink>
      <NavLink to="/admin/awards">Awards &amp; voters</NavLink>
    </nav>
  );
}
