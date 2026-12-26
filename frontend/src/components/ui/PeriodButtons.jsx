import React from 'react';
import useAddressFilters from '../../hooks/useAddressFilters';

const PERIODS = [['', 'All time'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year']];

/** The chosen number of days, kept in the page address. Empty means all time. */
export function usePeriod() {
  const { filters, setFilters } = useAddressFilters(['days']);
  const known = PERIODS.some(([days]) => days === filters.days);
  return [known ? filters.days : '', (days) => setFilters({ days })];
}

export default function PeriodButtons({ days, onChange }) {
  return (
    <div className="ticket-quick-row period-row" role="group" aria-label="Period">
      {PERIODS.map(([value, label]) => (
        <button key={value} type="button" className={`ticket-quick${value === days ? ' is-active' : ''}`}
          aria-pressed={value === days} onClick={() => onChange(value)}>
          {label}
        </button>
      ))}
    </div>
  );
}
