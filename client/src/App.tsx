/**
 * The page layout (header + footer) and the two routes:
 *   /         → PricingPage  (pick a plan)
 *   /success  → SuccessPage  (Stripe sends customers here after paying)
 */
import { Link, Route, Routes } from 'react-router';
import Logo from './components/Logo';
import PricingPage from './pages/PricingPage';
import SuccessPage from './pages/SuccessPage';

export default function App() {
  return (
    <div className="app">
      <header className="header">
        <Link to="/" className="logo">
          <Logo />
        </Link>
      </header>

      <main>
        <Routes>
          <Route path="/" element={<PricingPage />} />
          <Route path="/success" element={<SuccessPage />} />
        </Routes>
      </main>

      <footer className="footer">
        Demo store in Stripe test mode. No real payments. Pay with card <code>4242 4242 4242 4242</code>, any future date, any CVC.
      </footer>
    </div>
  );
}
