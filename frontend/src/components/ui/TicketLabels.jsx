import React from 'react';
import { getStatusColor, getPriorityColor, getStatusSteps } from '../../constants/statusConfig';
import { getSla } from '../../utils/sla';

export function StatusBadge({ status }) {
  const { bg, color, dot } = getStatusColor(status);
  return (
    <span className="ui-status" style={{ background: bg, color }}>
      <span className="ui-status-dot" style={{ background: dot }} />
      {status}
    </span>
  );
}

/** Bars plus the name, so priority never relies on colour alone. */
export function PriorityLabel({ priority }) {
  const { color, dot, level } = getPriorityColor(priority);
  return (
    <span className="ui-priority" style={{ color }}>
      <span className="ui-priority-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <span key={bar} style={{ height: 3 + bar * 2, background: bar <= level ? dot : undefined }} />
        ))}
      </span>
      {priority}
    </span>
  );
}

/** Time left until the deadline, with a bar that fills as the time is used. */
export function SlaMeter({ ticket, wide = false }) {
  const sla = getSla(ticket);
  if (!sla) return <span className="ui-sla-none">{wide ? 'Finished' : '–'}</span>;
  return (
    <span className={`ui-sla ui-sla-${sla.tone}${wide ? ' ui-sla-wide' : ''}`}>
      <span className="ui-sla-text">{sla.text}</span>
      <span className="ui-sla-track" aria-hidden="true">
        <span className="ui-sla-fill" style={{ width: `${sla.used}%` }} />
      </span>
    </span>
  );
}

export function StatusTracker({ status }) {
  const steps = getStatusSteps(status);
  const current = steps.indexOf(status);
  return (
    <ol className="ui-steps">
      {steps.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'next';
        return (
          <li
            key={step}
            className={`ui-step ui-step-${state}`}
            aria-current={state === 'current' ? 'step' : undefined}
            style={state === 'current' ? { '--step': getStatusColor(step).dot } : undefined}
          >
            {step}
          </li>
        );
      })}
    </ol>
  );
}
