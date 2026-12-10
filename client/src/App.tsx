/**
 * The page layout (header + footer) and the routes:
 *   /         → PricingPage  (pick a plan)
 *   /success  → SuccessPage  (Stripe sends customers here after paying)
 *   /login    → LoginPage    (demo login with the email used at Checkout)
 *   /account  → AccountPage  (subscription status, billing history, cancel)
 */
import { Link, Route, Routes, useLocation } from 'react-router';
import { getSavedEmail } from './accountEmail';
import Logo from './components/Logo';
import AccountPage from './pages/AccountPage';
import LoginPage from './pages/LoginPage';
import PricingPage from './pages/PricingPage';
import SuccessPage from './pages/SuccessPage';

export default function App() {
  // Re-render the header on every page change, so the link switches as soon as you log in or out.
  useLocation();
  const loggedIn = getSavedEmail() !== null;

  return (
    <div className="app">
      <header className="header">
        <Link to="/" className="logo">
          <Logo />
        </Link>
        <Link to={loggedIn ? '/account' : '/login'} className="header-link">
          {loggedIn ? 'My account' : 'Log in'}
        </Link>
      </header>

      <main>
        <Routes>
          <Route path="/" element={<PricingPage />} />
          <Route path="/success" element={<SuccessPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/account" element={<AccountPage />} />
        </Routes>
      </main>

      <footer className="footer">
        Demo store in Stripe test mode. No real payments. Pay with card <code>4242 4242 4242 4242</code>, any future date, any CVC.
      </footer>
    </div>
  );
}
