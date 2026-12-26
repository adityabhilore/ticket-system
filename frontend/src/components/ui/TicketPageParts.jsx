import React from 'react';

export function BackButton({ children, onClick }) {
  return (
    <button type="button" className="page-back" onClick={onClick}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" aria-hidden="true">
        <polyline points="15 18 9 12 15 6" />
      </svg>
      {children}
    </button>
  );
}

/** Shown in place of a ticket that could not be loaded. `problem` comes from useTicket. */
export function TicketProblem({ problem, onRetry }) {
  return (
    <div className="ticket-list-message" role="alert">
      {problem.text}{' '}
      {problem.canRetry && <button type="button" className="row-action" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function TicketDetailsList({ items }) {
  return (
    <dl className="ticket-details">
      {items.filter(([, value]) => value).map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}
