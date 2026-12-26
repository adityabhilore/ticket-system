import React from 'react';

/** Bars with a name and a number. Each row: { name, label, value, color }; `label` may be an element. */
export default function BarList({ rows }) {
  const most = Math.max(...rows.map((row) => row.value), 1);
  return (
    <ul className="bar-list">
      {rows.map(({ name, label, value, color }) => (
        <li key={name}>
          <span className="bar-list-label">{label || name}</span>
          <span className="bar-list-track" aria-hidden="true">
            {value > 0 && <span style={{ width: `${(value / most) * 100}%`, background: color }} />}
          </span>
          <span className="bar-list-value">{value}</span>
        </li>
      ))}
    </ul>
  );
}
