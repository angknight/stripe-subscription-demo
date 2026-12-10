/**
 * Login page (demo login): the customer types the email they used at Checkout.
 * If Stripe has a Customer with that email, we remember it and open the account page.
 *
 * There's no password or code, so this is for test mode only. A real app would email the
 * customer a one-time code first, to prove the email is theirs (see server/src/routes/account.ts).
 */
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { getSavedEmail, saveEmail } from '../accountEmail';
import { getAccountView, saveAccountView, type AccountView } from '../accountView';
import { createPortalSession, getAccount } from '../api';
import SegmentedToggle, { type ToggleOption } from '../components/SegmentedToggle';

/** The two account pages a demo visitor can compare. */
const VIEW_OPTIONS: ToggleOption<AccountView>[] = [
  { value: 'nobench', label: 'No Bench page' },
  { value: 'portal', label: 'Stripe portal' },
];

const VIEW_HINT: Record<AccountView, string> = {
  nobench: 'Our own account page, built with the Stripe API.',
  portal: "Stripe's hosted customer portal, set up in the Stripe Dashboard.",
};

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const prefilledEmail = searchParams.get('email'); // set by the success page's "Manage your subscription" link

  const [email, setEmail] = useState(prefilledEmail ?? '');
  const [view, setView] = useState<AccountView>(getAccountView);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already logged in (and not arriving with a different email): go straight to the account page.
  const savedEmail = getSavedEmail();
  if (savedEmail && (!prefilledEmail || prefilledEmail === savedEmail)) {
    return <Navigate to="/account" replace />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault(); // stay on this page; we handle the form ourselves
    if (loading) return; // aria-disabled (not disabled) keeps the button focusable, so ignore repeat clicks here
    setError(null);
    setLoading(true);
    try {
      // Check the email has a subscription before "logging in", so a typo gets a clear message here.
      await getAccount(email);
      saveEmail(email.trim());
      if (view === 'portal') {
        window.location.href = await createPortalSession(email.trim()); // leave our site for Stripe's portal
      } else {
        navigate('/account');
      }
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <div className="result-card login-card">
      <h1>Log in to No Bench</h1>
      <p>Check your subscription, see your billing history, or cancel.</p>

      <form onSubmit={handleSubmit} className="login-form" noValidate>
        <label htmlFor="login-email">Email</label>
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'login-error' : 'login-hint'}
        />
        {error && (
          <div id="login-error" className="notice error" role="alert">
            {error}
          </div>
        )}
        <div className="view-choice">
          <span aria-hidden="true">Show my account on</span>
          <SegmentedToggle
            options={VIEW_OPTIONS}
            value={view}
            onChange={(next) => {
              setView(next);
              saveAccountView(next); // remembered for later visits
            }}
            label="Show my account on"
          />
          <p className="view-hint">{VIEW_HINT[view]}</p>
        </div>
        <button type="submit" className="subscribe-button" aria-disabled={loading} aria-busy={loading}>
          {loading ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <p id="login-hint" className="demo-note">
        Demo login: enter the email you used at Checkout. A real app would send you a code to confirm it's you.
      </p>
    </div>
  );
}
