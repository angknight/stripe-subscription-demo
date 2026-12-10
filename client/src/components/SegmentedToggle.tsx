/**
 * A pill-shaped switch between a few options, e.g. Monthly / Annual.
 *
 * Built as an ARIA radio group, so it behaves like native radio buttons for keyboard and
 * screen-reader users: Tab moves into the group (to the selected option) and out again,
 * and the arrow keys change the selection.
 */
import { useRef, type KeyboardEvent } from 'react';

export interface ToggleOption<T extends string> {
  value: T;
  label: string;
  /** Small highlighted label after the text, e.g. "2 months free". */
  badge?: string;
}

interface Props<T extends string> {
  options: ToggleOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** What the choice is about, read out by screen readers, e.g. "Billing period". */
  label: string;
  className?: string;
}

export default function SegmentedToggle<T extends string>({ options, value, onChange, label, className }: Props<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function handleKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const current = options.findIndex((option) => option.value === value);
    const next = (current + step + options.length) % options.length;
    onChange(options[next].value);
    buttons.current[next]?.focus();
  }

  return (
    <div className={`segmented-toggle ${className ?? ''}`} role="radiogroup" aria-label={label} onKeyDown={handleKeyDown}>
      {options.map((option, index) => {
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
