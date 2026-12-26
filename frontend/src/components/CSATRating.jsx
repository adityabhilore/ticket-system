import React, { useState } from 'react';
import { submitCSATRating } from '../services/csatService';
import { notify } from './ui/Feedback';

const MIN_COMMENT = 10;
const LABELS = ['Very poor', 'Poor', 'Average', 'Good', 'Excellent'];

/** Lets the client who raised a solved ticket rate it. */
export default function CSATRating({ ticketId, onSuccess }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!stars) return setError('Please choose a number of stars.');
    if (comment.trim().length < MIN_COMMENT) {
      return setError(`Please write at least ${MIN_COMMENT} characters.`);
    }
    setError('');
    setSending(true);
    try {
      await submitCSATRating(ticketId, stars, comment.trim());
      notify.success('Thank you for your feedback');
      return onSuccess();
    } catch (err) {
      setSending(false);
      return setError(err?.response?.data?.message || 'Could not send your rating. Please try again.');
    }
  };

  return (
    <form className="ticket-card rating" onSubmit={handleSubmit} noValidate>
      <h2 id="rating-title">How did we do?</h2>
      <div className="rating-stars" role="radiogroup" aria-labelledby="rating-title">
        {LABELS.map((label, index) => (
          <label key={label} className={index < stars ? 'is-on' : ''} title={label}>
            <input type="radio" name="stars" checked={stars === index + 1} disabled={sending}
              onChange={() => { setStars(index + 1); setError(''); }}
              aria-label={`${index + 1} out of 5, ${label}`} />
            <span aria-hidden="true">★</span>
          </label>
        ))}
        <span className="rating-label" aria-hidden="true">{LABELS[stars - 1]}</span>
      </div>
      <label className="field-label" htmlFor="rating-comment">What went well, or what could be better?</label>
      <textarea id="rating-comment" className="ui-input" rows={2} maxLength={500} value={comment}
        onChange={(e) => { setComment(e.target.value); setError(''); }} readOnly={sending} />
      {error && <p className="field-error" role="alert">{error}</p>}
      <button type="submit" className="ui-btn ui-btn-primary" disabled={sending}>
        {sending ? 'Sending...' : 'Send feedback'}
      </button>
    </form>
  );
}
