/**
 * Success page. Stripe redirects here after checkout with ?session_id=cs_...
 * We ask our server (which asks Stripe) whether that session was really paid,
 * rather than assuming success just because the customer landed here.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { getCheckoutSession } from '../api';
import { formatDate, formatPrice } from '../format';
import type { SessionSummary } from '../types';

export default function SuccessPage() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id');

  const [session, setSession] = useState<SessionSummary | null>(null);
  const [error, setError] = useState<string | null>(sessionId ? null : 'No checkout session found.');

  useEffect(() => {
    if (!sessionId) return;
    getCheckoutSession(sessionId)
      .then(setSession)
      .catch((err: Error) => setError(err.message));
  }, [sessionId]);

  if (error) {
    return <ResultCard icon="⚠️" title="We couldn't confirm your payment" message={error} />;
  }
  if (!session) {
    return (
      <p className="loading" role="status">
        Confirming your payment…
      </p>
    );
  }

  const complete = session.status === 'complete';
  const paid = complete && session.paymentStatus === 'paid';
  // Bank debits (SEPA, ACH...) take a few days to clear: Checkout is complete but not yet paid.
  const processing = complete && session.paymentStatus === 'unpaid';

  if (!paid && !processing) {
    return <ResultCard icon="⚠️" title="Payment not completed" message="This checkout wasn't finished, so you haven't been charged." />;
  }

  const amount =
    session.amountTotal !== null && session.currency ? formatPrice(session.amountTotal, session.currency) : null;

  return (
    <ResultCard
      icon={paid ? '🎉' : '⏳'}
      title={paid ? 'Payment successful, welcome aboard!' : 'Subscription started. Payment processing.'}
      message={
        paid
          ? paidMessage(session)
          : "Your bank payment is on its way. It usually clears in a few business days, and we'll email you when it does."
      }
    >
      <dl className="receipt">
        <dt>Plan</dt>
        <dd>{session.planName}</dd>
        <dt>Amount</dt>
        <dd>{amount}{session.interval && ` / ${session.interval}`}</dd>
        {session.customerEmail && (
          <>
            <dt>Receipt sent to</dt>
            <dd>{session.customerEmail}</dd>
          </>
        )}
        <dt>Subscription status</dt>
        <dd>{session.subscriptionStatus}</dd>
      </dl>
      {session.customerEmail && (
        <p>
          <Link to={`/login?email=${encodeURIComponent(session.customerEmail)}`} className="back-link">
            Manage your subscription
          </Link>
        </p>
      )}
    </ResultCard>
  );
}

/** How each Stripe billing interval reads in a sentence: "your Premium annual subscription". */
const INTERVAL_ADJECTIVE: Record<string, string> = { day: 'daily', week: 'weekly', month: 'monthly', year: 'annual' };

/**
 * The welcome message after a successful payment, e.g.
 * "Your Premium annual subscription is active as of December 4, 2026. Grab the snacks, kickoff is
 *  whenever you want. Your next payment of $199.99 will be billed automatically on December 4, 2027."
 * Every detail comes from Stripe. Any detail Stripe didn't send is left out of the sentence.
 */
function paidMessage(session: SessionSummary): string {
  const plan = [session.planName, session.interval && INTERVAL_ADJECTIVE[session.interval]].filter(Boolean).join(' ');
  const asOf = session.startDate !== null ? ` as of ${formatDate(session.startDate)}` : '';
  let message = `Your ${plan ? `${plan} ` : ''}subscription is active${asOf}. Grab the snacks, kickoff is whenever you want.`;

  if (session.nextBillingDate !== null && session.renewalAmount !== null && session.currency) {
    message += ` Your next payment of ${formatPrice(session.renewalAmount, session.currency)} will be billed automatically on ${formatDate(session.nextBillingDate)}.`;
  }
  return message;
}

/** The centered card used for every outcome on this page. */
function ResultCard({ icon, title, message, children }: { icon: string; title: string; message: string; children?: ReactNode }) {
  return (
    <div className="result-card">
      {/* Decorative: the heading already says what happened */}
      <div className="result-icon" aria-hidden="true">
        {icon}
      </div>
      <h1>{title}</h1>
      <p>{message}</p>
      {children}
      <Link to="/" className="back-link">
        <span aria-hidden="true">←</span> Back to plans
      </Link>
    </div>
  );
}
