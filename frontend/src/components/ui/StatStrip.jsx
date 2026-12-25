import React from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * A row of coloured figure cards. Each item: { label, value, hint, tone, alert, to }.
 * `tone` picks the colour (see .ui-stat-* in theme.css); `alert` makes the card red
 * when its figure is above zero and grey otherwise; `to` makes it a link.
 */
export default function StatStrip({ items }) {
  const navigate = useNavigate();
  return (
    <div className="ui-stats" style={{ '--stats': items.length }}>
      {items.map(({ label, value, hint, tone, alert, to }) => {
        const Cell = to ? 'button' : 'div';
        const colour = alert ? (Number(value) > 0 ? 'red' : 'grey') : tone || 'indigo';
        return (
          <Cell
            key={label}
            className={`ui-stat ui-stat-${colour}`}
            {...(to && { type: 'button', onClick: () => navigate(to) })}
          >
            <span className="ui-stat-label">{label}</span>
            <span className="ui-stat-value">{value}</span>
            {hint && <span className="ui-stat-hint">{hint}</span>}
          </Cell>
        );
      })}
    </div>
  );
}
