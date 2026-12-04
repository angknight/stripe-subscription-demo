/**
 * Success page. Stripe redirects here after checkout with ?session_id=cs_...
 * We ask our server (which asks Stripe) whether that session was really paid,
 * rather than assuming success just because the customer landed here.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { getCheckoutSession } from '../api';
import { formatPrice } from '../format';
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
    return <p className="loading">Confirming your payment…</p>;
  }

  const complete = session.status === 'complete';
  const paid = complete && session.paymentStatus === 'paid';
  // Bank debits (SEPA, ACH, Bacs...) take a few days to clear: Checkout is complete but not yet paid.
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
          ? 'Your subscription is active. Grab the snacks, kickoff is whenever you want.'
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
    </ResultCard>
  );
}

/** The centered card used for every outcome on this page. */
function ResultCard({ icon, title, message, children }: { icon: string; title: string; message: string; children?: ReactNode }) {
  return (
    <div className="result-card">
      <div className="result-icon">{icon}</div>
      <h1>{title}</h1>
      <p>{message}</p>
      {children}
      <Link to="/" className="back-link">
        ← Back to plans
      </Link>
    </div>
  );
}
