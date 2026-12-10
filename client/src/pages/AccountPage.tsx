/**
 * Account page: subscription status, billing history, and cancel.
 * Everything comes from Stripe through our server (server/src/routes/account.ts).
 *
 * Canceling takes effect at the end of the period the customer already paid for,
 * and can be undone until then with "Keep my subscription".
 */
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { forgetEmail, getSavedEmail } from '../accountEmail';
import { cancelSubscription, createPortalSession, getAccount, resumeSubscription } from '../api';
import { formatDate, formatPrice } from '../format';
import type { Account, AccountInvoice, AccountSubscription } from '../types';

export default function AccountPage() {
  const navigate = useNavigate();
  const email = getSavedEmail();

  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!email) return;
    getAccount(email)
      .then(setAccount)
      .catch((err: Error) => setError(err.message));
  }, [email]);

  // Not logged in: send them to the login page.
  if (!email) return <Navigate to="/login" replace />;

  function logOut() {
    forgetEmail();
    navigate('/');
  }

  /** Swap in a subscription the server just updated (after cancel or resume). */
  function replaceSubscription(updated: AccountSubscription) {
    setAccount((current) =>
      current && { ...current, subscriptions: current.subscriptions.map((sub) => (sub.id === updated.id ? updated : sub)) },
    );
  }

  return (
    <div className="account-page">
      <div className="account-header">
        <div>
          <h1>Your account</h1>
          <p className="account-email">Logged in as {email}</p>
        </div>
        <button type="button" className="button-secondary" onClick={logOut}>
          Log out
        </button>
      </div>

      {error && (
        <div className="notice error" role="alert">
          {error} <Link to="/login" onClick={forgetEmail}>Try another email</Link>
        </div>
      )}

      {!account && !error && (
        <p className="loading" role="status">
          Loading your account…
        </p>
      )}

      {account && (
        <>
          <section aria-labelledby="subscriptions-heading">
            <h2 id="subscriptions-heading">{account.subscriptions.length > 1 ? 'Subscriptions' : 'Subscription'}</h2>
            {account.subscriptions.length === 0 ? (
              <p className="account-empty">
                No subscriptions yet. <Link to="/">Pick a plan</Link>
              </p>
            ) : (
              account.subscriptions.map((subscription) => (
                <SubscriptionCard key={subscription.id} subscription={subscription} email={email} onChange={replaceSubscription} />
              ))
            )}
          </section>

          <section aria-labelledby="billing-heading">
            <h2 id="billing-heading">Billing history</h2>
            {account.invoices.length === 0 ? (
              <p className="account-empty">No payments yet.</p>
            ) : (
              <BillingHistory invoices={account.invoices} />
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** The billing period as a label next to the plan name: "Premium · Monthly". */
const INTERVAL_ADJECTIVE: Record<string, string> = { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Annual' };

/** Stripe's subscription statuses in plain words, for the badge. */
const STATUS_LABEL: Record<AccountSubscription['status'], string> = {
  active: 'Active',
  trialing: 'Free trial',
  past_due: 'Payment failed',
  unpaid: 'Unpaid',
  incomplete: 'Awaiting payment',
  incomplete_expired: 'Expired',
  canceled: 'Canceled',
  paused: 'Paused',
};

/** Subscriptions in these states are still running, so they can be canceled (matches the server). */
const CANCELABLE = ['active', 'trialing', 'past_due'];

/** One subscription: plan, price, status, and the cancel / keep buttons. */
function SubscriptionCard({
  subscription,
  email,
  onChange,
}: {
  subscription: AccountSubscription;
  email: string;
  onChange: (updated: AccountSubscription) => void;
}) {
  const [confirming, setConfirming] = useState(false); // showing "Are you sure?"
  const [busy, setBusy] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { planName, interval, status, amount, currency, currentPeriodEnd, cancelAtPeriodEnd, endedAt } = subscription;
  const canChange = CANCELABLE.includes(status);
  const ending = canChange && cancelAtPeriodEnd;
  const price = amount !== null ? formatPrice(amount, currency) : null;
  const periodEnd = currentPeriodEnd !== null ? formatDate(currentPeriodEnd) : null;

  async function run(action: typeof cancelSubscription) {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      onChange(await action(subscription.id, email));
      setConfirming(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** Opens Stripe's hosted customer portal for this subscription's Customer. */
  async function openPortal() {
    if (openingPortal) return;
    setError(null);
    setOpeningPortal(true);
    try {
      window.location.href = await createPortalSession(email, subscription.id); // leave our site for Stripe's portal
    } catch (err) {
      setError((err as Error).message);
      setOpeningPortal(false);
    }
  }

  const portalButton = (
    <button type="button" className="button-secondary" onClick={openPortal} aria-disabled={openingPortal} aria-busy={openingPortal}>
      {openingPortal ? 'Opening…' : 'Manage in Stripe portal'}
      {!openingPortal && <span aria-hidden="true"> ↗</span>}
    </button>
  );

  return (
    <article className="subscription-card">
      <div className="subscription-top">
        <div>
          <h3>
            {planName}
            {interval && <span className="subscription-interval"> · {INTERVAL_ADJECTIVE[interval] ?? interval}</span>}
          </h3>
          {price && (
            <p className="subscription-price">
              {price}
              {interval && <span className="plan-period"> / {interval}</span>}
            </p>
          )}
        </div>
        <span className={`status-badge status-${ending ? 'ending' : status}`}>{ending ? 'Canceled' : STATUS_LABEL[status]}</span>
      </div>

      {/* role="status" so screen readers announce the change after Cancel or Keep */}
      <p className="subscription-detail" role="status">
        {statusSentence(subscription, price, periodEnd, endedAt)}
      </p>

      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}

      {!confirming && (
        <div className="card-actions">
          {canChange && !ending && (
            <button type="button" className="button-secondary" onClick={() => setConfirming(true)}>
              Cancel subscription
            </button>
          )}
          {ending && (
            <button type="button" className="subscribe-button" onClick={() => run(resumeSubscription)} aria-disabled={busy} aria-busy={busy}>
              {busy ? 'Saving…' : 'Keep my subscription'}
            </button>
          )}
          {portalButton}
        </div>
      )}

      {canChange && !ending && confirming && (
        <div className="confirm-cancel" role="group" aria-labelledby={`confirm-${subscription.id}`}>
          <p id={`confirm-${subscription.id}`}>
            Cancel your {planName} plan? {periodEnd ? `You can keep watching until ${periodEnd}, and` : 'You'} won't be
            charged again.
          </p>
          <div className="confirm-buttons">
            <button type="button" className="button-danger" onClick={() => run(cancelSubscription)} aria-disabled={busy} aria-busy={busy}>
              {busy ? 'Canceling…' : 'Yes, cancel'}
            </button>
            <button type="button" className="button-secondary" onClick={() => setConfirming(false)}>
              Never mind
            </button>
          </div>
        </div>
      )}

    </article>
  );
}

/** One sentence explaining where the subscription stands. */
function statusSentence(subscription: AccountSubscription, price: string | null, periodEnd: string | null, endedAt: number | null): string {
  const { status, cancelAtPeriodEnd } = subscription;
  if (status === 'canceled' || status === 'incomplete_expired') {
    return endedAt !== null ? `Ended on ${formatDate(endedAt)}.` : 'This subscription has ended.';
  }
  if (cancelAtPeriodEnd) {
    return periodEnd ? `You can keep watching until ${periodEnd}. You won't be charged again.` : "You won't be charged again.";
  }
  if (status === 'past_due' || status === 'unpaid') {
    return "Your last payment didn't go through. We'll try again automatically, so make sure your payment method is up to date.";
  }
  if (status === 'paused') {
    return 'Paused in the Stripe portal. Resume it there.';
  }
  if (status === 'incomplete') {
    return "Your first payment hasn't completed yet.";
  }
  if (periodEnd) {
    return price ? `Renews on ${periodEnd} for ${price}.` : `Renews on ${periodEnd}.`;
  }
  return '';
}

/** Stripe's invoice statuses in plain words. */
const INVOICE_STATUS_LABEL: Record<string, string> = { paid: 'Paid', open: 'Due', void: 'Voided', uncollectible: 'Unpaid' };

/** The billing history table: one row per invoice, with links to Stripe's receipt page and PDF. */
function BillingHistory({ invoices }: { invoices: AccountInvoice[] }) {
  return (
    <div className="table-scroll">
      <table className="billing-table">
        <caption className="visually-hidden">Your invoices, newest first</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Invoice</th>
            <th scope="col">Amount</th>
            <th scope="col">Status</th>
            <th scope="col">
              <span className="visually-hidden">Links</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => (
            <tr key={invoice.id}>
              <td>{formatDate(invoice.created)}</td>
              <td>{invoice.number ?? '—'}</td>
              <td>{formatPrice(invoice.status === 'paid' ? invoice.amountPaid : invoice.amountDue, invoice.currency)}</td>
              <td>
                <span className={`invoice-status invoice-${invoice.status ?? 'unknown'}`}>
                  {invoice.status ? (INVOICE_STATUS_LABEL[invoice.status] ?? invoice.status) : '—'}
                </span>
              </td>
              <td className="invoice-links">
                {invoice.hostedInvoiceUrl && (
                  <a href={invoice.hostedInvoiceUrl} target="_blank" rel="noreferrer">
                    View<span className="visually-hidden"> invoice {invoice.number} (opens in a new tab)</span>
                  </a>
                )}
                {invoice.invoicePdf && (
                  <a href={invoice.invoicePdf} target="_blank" rel="noreferrer">
                    PDF<span className="visually-hidden"> of invoice {invoice.number} (opens in a new tab)</span>
                  </a>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
