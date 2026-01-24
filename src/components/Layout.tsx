import { Link, Outlet } from 'react-router-dom';

export function Layout() {
  return (
    <div className="app">
      <header className="header">
        <Link to="/" className="logo">
          Punchcard
        </Link>
        <nav>
          <Link to="/">Dashboard</Link>
          <Link to="/items/new">+ Add Item</Link>
        </nav>
      </header>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
