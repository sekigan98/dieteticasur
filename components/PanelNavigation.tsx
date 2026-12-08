'use client';

import { useId } from 'react';

type Props = {
  label: string;
  value: string;
  items: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
  className?: string;
};

// The same controlled selection drives the desktop buttons and the mobile menu.
export default function PanelNavigation({ label, value, items, onChange, className = '' }: Props) {
  const id = useId();
  return (
    <nav className={`panel-navigation ${className}`} aria-label={label}>
      <label className="panel-navigation-mobile" htmlFor={id}>
        <span>{label}</span>
        <select id={id} value={value} onChange={event => onChange(event.target.value)}>
          {items.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </label>
      <div className="panel-navigation-buttons">
        {items.map(([key, title]) => (
          <button type="button" key={key} className={value === key ? 'active' : ''}
            aria-current={value === key ? 'page' : undefined} onClick={() => onChange(key)}>
            {title}
          </button>
        ))}
      </div>
    </nav>
  );
}
