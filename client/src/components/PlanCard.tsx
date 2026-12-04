/** One plan's card: name, price for the chosen period and region, features, Subscribe button. */
import type { Region } from '../config/regions';
import { formatPrice } from '../format';
import type { BillingInterval, Plan } from '../types';

interface Props {
  plan: Plan;
  interval: BillingInterval;
  region: Region;
  featured?: boolean;
  loading: boolean;
  onSubscribe: (lookupKey: string) => void;
}

export default function PlanCard({ plan, interval, region, featured, loading, onSubscribe }: Props) {
  const price = plan.prices[interval];
  const amount = price.amounts[region.currency];
  const monthlyEquivalent = interval === 'annual' && amount !== undefined ? Math.round(amount / 12) : null;

  return (
    <div className={`plan-card ${featured ? 'featured' : ''}`}>
      {featured && <div className="plan-ribbon">Most popular</div>}
      <h2>{plan.name}</h2>
      <p className="plan-description">{plan.description}</p>

      <div className="plan-price">
        {amount !== undefined ? formatPrice(amount, region.currency, region.locale) : '—'}
        <span className="plan-period">/{interval === 'monthly' ? 'month' : 'year'}</span>
      </div>
      <p className="plan-subprice">
        {monthlyEquivalent !== null ? `That's ${formatPrice(monthlyEquivalent, region.currency, region.locale)}/month, billed yearly` : 'Billed monthly. Cancel anytime.'}
      </p>

      <ul className="plan-features">
        {plan.features.map((feature) => (
          <li key={feature}>{feature}</li>
        ))}
      </ul>

      <button className="subscribe-button" disabled={loading || amount === undefined} onClick={() => onSubscribe(price.lookupKey)}>
        {loading ? 'Redirecting to checkout…' : `Subscribe to ${plan.name}`}
      </button>
    </div>
  );
}
