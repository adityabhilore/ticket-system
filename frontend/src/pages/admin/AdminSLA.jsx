import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { isFinished, isOverdue } from '../../utils/sla';
import { PriorityLabel } from '../../components/ui/TicketLabels';
import { notify } from '../../components/ui/Feedback';
import '../../styles/admin.css';

/** Hours per PriorityID: Critical, High, Medium, Low. */
const PRESETS = {
  Standard: { 1: 4, 2: 8, 3: 24, 4: 72 },
  Strict: { 1: 1, 2: 4, 3: 8, 4: 24 },
  Relaxed: { 1: 8, 2: 24, 3: 48, 4: 168 },
};

export default function AdminSLA() {
  const [priorities, setPriorities] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [hours, setHours] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const showSaved = (rows) => {
    setPriorities(rows);
    setHours(Object.fromEntries(rows.map((p) => [p.PriorityID, String(p.SLAHours)])));
  };

  useEffect(() => {
    Promise.all([api.get('/admin/sla'), api.get('/admin/tickets')])
      .then(([slaRes, ticketsRes]) => {
        showSaved(slaRes.data.data || []);
        setTickets(ticketsRes.data.data || []);
      })
      .catch(() => setError('Could not load the SLA settings. Refresh the page to try again.'))
      .finally(() => setLoading(false));
  }, []);

  const changed = priorities.filter((p) => Number(hours[p.PriorityID]) !== p.SLAHours);
  const valid = priorities.every((p) => {
    const value = Number(hours[p.PriorityID]);
    return Number.isInteger(value) && value >= 1;
  });

  const applyPreset = (preset) =>
    setHours((current) => ({
      ...current,
      ...Object.fromEntries(Object.entries(preset).map(([id, value]) => [id, String(value)])),
    }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await Promise.all(
        changed.map((p) => api.put(`/admin/sla/${p.PriorityID}`, { slaHours: Number(hours[p.PriorityID]) }))
      );
      showSaved(priorities.map((p) => ({ ...p, SLAHours: Number(hours[p.PriorityID]) })));
      notify.success('SLA hours saved');
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not save the SLA hours. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">SLA settings</h1>
          <p className="admin-page-sub">
            How many hours the team has to resolve a ticket. After that it is marked overdue. Changes apply to new tickets.
          </p>
        </div>
      </div>

      {error && <div className="admin-alert admin-alert-error">{error}</div>}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--ink-faint)' }}>
          Loading SLA settings...
        </div>
      ) : (
        <form className="admin-card sla-form" onSubmit={save}>
          <table className="report-table">
            <thead>
              <tr>
                <th>Priority</th>
                <th>Hours to resolve</th>
                <th>Open tickets</th>
                <th>Overdue</th>
              </tr>
            </thead>
            <tbody>
              {priorities.map((p) => {
                const own = tickets.filter((t) => t.PriorityID === p.PriorityID);
                const overdue = own.filter((t) => isOverdue(t)).length;
                return (
                  <tr key={p.PriorityID}>
                    <td><PriorityLabel priority={p.PriorityName} /></td>
                    <td>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        aria-label={`Hours to resolve ${p.PriorityName} tickets`}
                        value={hours[p.PriorityID] ?? ''}
                        onChange={(e) => setHours({ ...hours, [p.PriorityID]: e.target.value })}
                      />
                    </td>
                    <td>{own.filter((t) => !isFinished(t)).length}</td>
                    <td className={overdue > 0 ? 'is-alert' : undefined}>{overdue}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="sla-form-footer">
            <div className="sla-presets">
              <span>Fill in</span>
              {Object.entries(PRESETS).map(([name, preset]) => (
                <button key={name} type="button" className="row-action" onClick={() => applyPreset(preset)}>
                  {name}
                </button>
              ))}
            </div>
            <div className="page-actions">
              <button
                type="button"
                className="ui-btn"
                disabled={!changed.length || saving}
                onClick={() => showSaved(priorities)}
              >
                Undo changes
              </button>
              <button
                type="submit"
                className="ui-btn ui-btn-primary"
                disabled={!changed.length || !valid || saving}
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
