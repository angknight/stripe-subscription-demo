/**
 * Monthly / Annual switch.
 *
 * Built as an ARIA radio group, so it behaves like native radio buttons for keyboard and
 * screen-reader users: Tab moves into the group (to the selected option) and out again,
 * and the arrow keys change the selection.
 */
import { useRef, type KeyboardEvent } from 'react';
import type { BillingInterval } from '../types';

interface Props {
  value: BillingInterval;
  onChange: (interval: BillingInterval) => void;
}

const OPTIONS: { value: BillingInterval; label: string; badge?: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual', badge: '2 months free' },
];

export default function BillingToggle({ value, onChange }: Props) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function handleKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const current = OPTIONS.findIndex((option) => option.value === value);
    const next = (current + step + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[next].value);
    buttons.current[next]?.focus();
  }

  return (
    <div className="billing-toggle" role="radiogroup" aria-label="Billing period" onKeyDown={handleKeyDown}>
      {OPTIONS.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            className={selected ? 'active' : ''}
            onClick={() => onChange(option.value)}
          >
            {option.label}
            {option.badge && (
              <>
                {/* Comma so screen readers pause: "Annual, 2 months free" */}
                <span className="visually-hidden">, </span>
                <span className="badge">{option.badge}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
