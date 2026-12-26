import React, { useState } from 'react';
import api from '../services/api';
import { notify } from './ui/Feedback';

/** Asks the client who raised a Resolved ticket whether it is fixed. `onAnswered` reloads the ticket. */
export default function ConfirmFix({ ticketId, onAnswered }) {
  const [askingReason, setAskingReason] = useState(false);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  const answer = async (fixed) => {
    setSending(true);
    try {
      await api.post(`/tickets/${ticketId}/answer`, { fixed, reason: reason.trim() });
      notify.success(fixed ? 'Thank you. The ticket is closed.' : 'The ticket is open again. We told the team.');
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Could not send your answer. Please try again.');
    }
    await onAnswered(); // also after an error, because the ticket may have changed
    setSending(false);
  };

  const handleReopen = (e) => {
    e.preventDefault();
    if (reason.trim() && !sending) answer(false);
  };

  if (askingReason) {
    return (
      <form className="ticket-card confirm-fix" onSubmit={handleReopen}>
        <h2><label htmlFor="reopen-reason">What is still wrong?</label></h2>
        <textarea id="reopen-reason" className="ui-input" rows={3} autoFocus value={reason}
          onChange={(e) => setReason(e.target.value)} readOnly={sending} />
        <div className="confirm-fix-actions">
          <button type="submit" className="ui-btn ui-btn-primary" disabled={sending || !reason.trim()}>
            {sending ? 'Sending...' : 'Reopen ticket'}
          </button>
          <button type="button" className="ui-btn" disabled={sending} onClick={() => setAskingReason(false)}>
            Cancel
          </button>
        </div>
      </form>
    );
  }
  return (
    <section className="ticket-card confirm-fix" aria-labelledby="confirm-fix-title">
      <h2 id="confirm-fix-title">Is your problem fixed?</h2>
      <p>If you say yes, we close the ticket.</p>
      <div className="confirm-fix-actions">
        <button type="button" className="ui-btn ui-btn-primary" disabled={sending} onClick={() => answer(true)}>
          {sending ? 'Sending...' : 'Yes, it is fixed'}
        </button>
        <button type="button" className="ui-btn" disabled={sending} onClick={() => setAskingReason(true)}>
          No, reopen it
        </button>
      </div>
    </section>
  );
}
