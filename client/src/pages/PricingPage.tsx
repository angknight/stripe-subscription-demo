/**
 * Pricing page: the customer picks a region, monthly or annual, and a plan.
 * Clicking Subscribe asks our server for a Checkout Session, then sends the
 * browser to Stripe's hosted checkout page.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { createCheckoutSession, getPlans } from '../api';
import BillingToggle from '../components/BillingToggle';
import PlanCard from '../components/PlanCard';
import RegionPicker from '../components/RegionPicker';
import { BRAND } from '../config/brand';
import { guessRegion } from '../config/regions';
import type { BillingInterval, Plan } from '../types';

export default function PricingPage() {
  const [searchParams] = useSearchParams();
  const canceled = searchParams.get('canceled') === 'true'; // set by Checkout's cancel_url

  const [plans, setPlans] = useState<Plan[]>([]);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [region, setRegion] = useState(guessRegion);
  const [loadingKey, setLoadingKey] = useState<string | null>(null); // which plan is redirecting
  const [error, setError] = useState<string | null>(null);

  // Load plans and prices once when the page opens.
  useEffect(() => {
    getPlans()
      .then(setPlans)
      .catch((err: Error) => setError(err.message));
  }, []);

  async function handleSubscribe(lookupKey: string) {
    setError(null);
    setLoadingKey(lookupKey);
    try {
      const checkoutUrl = await createCheckoutSession(lookupKey, region.currency);
      window.location.href = checkoutUrl; // leave our site for Stripe Checkout
    } catch (err) {
      setError((err as Error).message);
      setLoadingKey(null);
    }
  }

  return (
    <div className="pricing-page">
      <section className="hero">
        <h1>{BRAND.tagline}</h1>
        <p>Football, basketball, cricket, F1, tennis and more. One subscription, every match.</p>
      </section>

      {/* role="status" / role="alert" make screen readers read these messages out when they appear */}
      {canceled && (
        <div className="notice" role="status">
          Checkout canceled. You haven't been charged. Pick a plan whenever you're ready.
        </div>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}

      <div className="controls">
        <BillingToggle value={billingInterval} onChange={setBillingInterval} />
        <RegionPicker value={region} onChange={setRegion} />
      </div>

      {plans.length === 0 && !error ? (
        <p className="loading" role="status">Loading plans…</p>
      ) : (
        <div className="plan-grid">
          {plans.map((plan) => (
            <PlanCard
              key={plan.key}
              plan={plan}
              interval={billingInterval}
              region={region}
              featured={plan.key === 'premium'}
              loading={loadingKey === plan.prices[billingInterval].lookupKey}
              onSubscribe={handleSubscribe}
            />
          ))}
        </div>
      )}

      <p className="payment-methods">
        Pay with card (credit, debit or prepaid), Apple Pay, Google Pay or Link
        {region.localMethods.length > 0 && <>, or {region.localMethods.join(', ')}</>}.
      </p>
    </div>
  );
}
