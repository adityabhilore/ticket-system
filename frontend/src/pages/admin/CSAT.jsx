import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import useLoad from '../../hooks/useLoad';
import BarList from '../../components/ui/BarList';
import PeriodButtons, { usePeriod } from '../../components/ui/PeriodButtons';
import StatStrip from '../../components/ui/StatStrip';
import { TicketProblem } from '../../components/ui/TicketPageParts';
import { formatDate } from '../../utils/ticketText';

const PAGE_SIZE = 25;
const LOW = 3; // the server counts ratings up to this as low

const starsText = (count) => `${count} ${count === 1 ? 'star' : 'stars'}`;

function Stars({ count }) {
  return (
    <span className="stars" role="img" aria-label={`${count} of 5 stars`}>
      {'★'.repeat(count)}<span>{'★'.repeat(5 - count)}</span>
    </span>
  );
}

function Ratings({ report }) {
  const [onlyLow, setOnlyLow] = useState(false);
  const [count, setCount] = useState(PAGE_SIZE);
  const { total, average, low, finished, byStars, byProduct, ratings } = report;
  const shown = onlyLow ? ratings.filter((rating) => rating.Stars <= LOW) : ratings;
  const show = (lowOnly) => { setOnlyLow(lowOnly); setCount(PAGE_SIZE); };

  return (
    <>
      <StatStrip
        items={[
          { label: 'Average rating', tone: 'amber', value: average === null ? '–' : average.toFixed(1), hint: 'out of 5 stars' },
          { label: 'Ratings', tone: 'indigo', value: total },
          { label: 'Low ratings', value: low, alert: true, hint: `${LOW} stars or fewer` },
          {
            label: 'Finished tickets rated', tone: 'teal',
            value: finished.total > 0 ? `${Math.round((finished.rated / finished.total) * 100)}%` : '–',
            hint: `${finished.rated} of ${finished.total} finished tickets`,
          },
        ]}
      />

      {total === 0 ? (
        <div className="ticket-list-message">No ratings in this time. Clients can rate a ticket once it is resolved or closed.</div>
      ) : (
        <>
          <div className="chart-pair">
            <div className="card">
              <h2 className="card-title">Ratings by stars</h2>
              <BarList rows={byStars.map(({ stars, total: value }) => ({ name: starsText(stars), value, color: '#C98A12' }))} />
            </div>
            <div className="card">
              <h2 className="card-title">Products, lowest rating first</h2>
              <table className="report-table">
                <thead><tr><th>Product</th><th>Average</th><th>Ratings</th><th>Low</th></tr></thead>
                <tbody>
                  {byProduct.map((product) => (
                    <tr key={product.id ?? 'none'}>
                      <td>{product.name || 'No product chosen'}</td>
                      <td>{product.average.toFixed(1)}</td>
                      <td>{product.total}</td>
                      <td className={product.low > 0 ? 'is-alert' : undefined}>{product.low}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="ticket-quick-row period-row" role="group" aria-label="Which ratings">
            {[[false, 'All ratings'], [true, `Low ratings (${low})`]].map(([value, label]) => (
              <button key={label} type="button" className={`ticket-quick${onlyLow === value ? ' is-active' : ''}`}
                aria-pressed={onlyLow === value} onClick={() => show(value)}>
                {label}
              </button>
            ))}
          </div>

          {shown.length === 0 ? <div className="ticket-list-message">No low ratings in this time.</div> : (
            <div className="admin-table-container">
              <table className="ticket-table ticket-table-stack list-table log-table">
                <thead><tr><th>What the client said</th><th>Ticket</th><th>Client</th><th>Engineer</th><th>When</th></tr></thead>
                <tbody>
                  {shown.slice(0, count).map((rating) => (
                    <tr key={rating.RatingID}>
                      <td className="ticket-cell log-what"><Stars count={rating.Stars} /><div>{rating.Comment}</div></td>
                      <td className="log-ticket">
                        <Link className="ticket-title" to={`/admin/tickets/${rating.TicketID}`}>#{rating.TicketID} {rating.Title}</Link>
                      </td>
                      <td>{rating.UserName}<div className="ticket-meta">{rating.CompanyName}</div></td>
                      <td>{rating.EngineerName || 'Not assigned'}</td>
                      <td className="nowrap">{formatDate(rating.CreatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {shown.length > count && (
            <div className="ticket-load-more">
              <button type="button" className="ui-btn" onClick={() => setCount(count + PAGE_SIZE)}>Show more</button>
            </div>
          )}
        </>
      )}
    </>
  );
}

export default function CSATDashboard() {
  const [days, setDays] = usePeriod();
  const { data, problem, reload } = useLoad([`/csat/stats${days && `?days=${days}`}`]);

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Ratings</h1>
          <p className="admin-page-sub">What clients of all companies think of the help they got</p>
        </div>
      </div>
      <PeriodButtons days={days} onChange={setDays} />
      {problem && <TicketProblem problem={problem} onRetry={reload} />}
      {!problem && !data && <div className="ticket-list-message">Loading ratings...</div>}
      {data && <Ratings report={data[0]} />}
    </div>
  );
}
