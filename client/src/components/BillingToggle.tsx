/** Monthly / Annual switch. */
import type { BillingInterval } from '../types';

interface Props {
  value: BillingInterval;
  onChange: (interval: BillingInterval) => void;
}

export default function BillingToggle({ value, onChange }: Props) {
  return (
    <div className="billing-toggle" role="radiogroup" aria-label="Billing period">
      <button role="radio" aria-checked={value === 'monthly'} className={value === 'monthly' ? 'active' : ''} onClick={() => onChange('monthly')}>
        Monthly
      </button>
      <button role="radio" aria-checked={value === 'annual'} className={value === 'annual' ? 'active' : ''} onClick={() => onChange('annual')}>
        Annual <span className="badge">2 months free</span>
      </button>
    </div>
  );
}
