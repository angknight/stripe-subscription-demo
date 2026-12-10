/**
 * Monthly / Annual switch on the pricing page (see SegmentedToggle for keyboard behavior).
 */
import type { BillingInterval } from '../types';
import SegmentedToggle, { type ToggleOption } from './SegmentedToggle';

interface Props {
  value: BillingInterval;
  onChange: (interval: BillingInterval) => void;
}

const OPTIONS: ToggleOption<BillingInterval>[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual', badge: '2 months free' },
];

export default function BillingToggle({ value, onChange }: Props) {
  return <SegmentedToggle options={OPTIONS} value={value} onChange={onChange} label="Billing period" />;
}
