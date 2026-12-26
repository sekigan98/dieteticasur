'use client';

import { useId } from 'react';

type Props = {
  label: string;
  value: string;
  items: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
  className?: string;
  groups?: readonly {label:string;items:readonly (readonly [string,string,...string[]])[]}[];
};

// The same controlled selection drives the desktop buttons and the mobile menu.
export default function PanelNavigation({ label, value, items, onChange, className = '',groups }: Props) {
  const id = useId();
  return (
    <nav className={`panel-navigation ${className}`} aria-label={label}>
      <label className="panel-navigation-mobile" htmlFor={id}>
        <span>{label}</span>
        <select id={id} value={value} onChange={event => onChange(event.target.value)}>
          {groups?groups.map(group=><optgroup key={group.label} label={group.label}>{group.items.map(([key,title])=><option key={key} value={key}>{title}</option>)}</optgroup>):items.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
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
