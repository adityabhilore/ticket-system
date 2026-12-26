import React, { useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { notify } from './ui/Feedback';
import { splitIssueType } from '../utils/ticketText';

const DAY = 864e5;

const formatTime = (value) => {
  const date = new Date(value);
  const ago = Date.now() - date;
  if (ago < 6e4) return 'just now';
  if (ago < 36e5) return `${Math.floor(ago / 6e4)}m ago`;
  if (ago < DAY) return `${Math.floor(ago / 36e5)}h ago`;
  return date.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    ...(ago > 300 * DAY && { year: 'numeric' }),
  });
};

const Message = React.forwardRef(({ name, label, time, kind, children }, ref) => (
  <li ref={ref} className={`conversation-message is-${kind}`}>
    <div className="conversation-meta">
      <strong>{name}</strong>
      {label && <span>{label}</span>}
      <time dateTime={new Date(time).toISOString()} title={new Date(time).toLocaleString('en-IN')}>
        {formatTime(time)}
      </time>
      {kind === 'note' && <span className="conversation-private">Internal note, hidden from the client</span>}
    </div>
    <div className="conversation-text">{children}</div>
  </li>
));

/**
 * The ticket's description, replies and internal notes, with the reply box kept
 * in view. `onSent` reloads the ticket. Only staff can write internal notes.
 */
export default function TicketConversation({ ticket, comments, currentUserId, isStaff, onSent }) {
  const [text, setText] = useState('');
  const [wantsNote, setWantsNote] = useState(false);
  const [sending, setSending] = useState(false);
  const [showLatest, setShowLatest] = useState(false);
  const lastMessage = useRef(null);

  const isClosed = ticket.StatusName === 'Closed';
  // On a closed ticket the only thing left to write is an internal note
  const isNote = isStaff && (wantsNote || isClosed);

  const scrollToLatest = () => lastMessage.current?.scrollIntoView({ block: 'center' });

  // After sending, once the new message is in the list
  useEffect(() => {
    if (!showLatest) return;
    scrollToLatest();
    setShowLatest(false);
  }, [showLatest]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      await api.post(`/tickets/${ticket.TicketID}/comment`, { content: text.trim(), isInternal: isNote });
      setText('');
      notify.success(isNote ? 'Internal note saved' : 'Reply sent');
      await onSent();
      setShowLatest(true);
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Could not send this. Your text is still here.');
    } finally {
      setSending(false);
    }
  };

  // The client who raised the ticket has buttons for this (ConfirmFix)
  const hint = isNote
    ? 'Only your team can see this note.'
    : isStaff ? 'The client will see this reply.'
      : ticket.StatusName === 'Resolved' && ticket.CreatedByID !== currentUserId ? 'Still not fixed? Reply here to tell our team.' : '';

  return (
    <section className="ticket-card conversation" aria-label="Conversation">
      <div className="conversation-header">
        <h2>Conversation</h2>
        {comments.length > 3 && (
          <button type="button" className="row-action" onClick={scrollToLatest}>Go to latest message</button>
        )}
      </div>

      <ol className="conversation-list">
        <Message name={ticket.CreatedByName} label="raised this ticket" time={ticket.CreatedAt} kind="opening">
          {splitIssueType(ticket.Description).text || 'No description provided.'}
        </Message>
        {comments.map((comment, index) => {
          const isMe = Number(comment.UserID) === currentUserId;
          const kind = comment.IsInternal ? 'note' : comment.UserRole === 'Client' ? 'client' : 'staff';
          return (
            <Message key={comment.CommentID} ref={index === comments.length - 1 ? lastMessage : undefined}
              name={isMe ? 'You' : comment.UserName} label={isMe ? '' : comment.UserRole}
              time={comment.CreatedAt} kind={kind}>
              {comment.Content}
            </Message>
          );
        })}
      </ol>

      {isClosed && !isStaff ? (
        <p className="conversation-closed">This ticket is closed, so no more replies can be added.</p>
      ) : (
        <form className={`reply-box${isNote ? ' is-note' : ''}`} onSubmit={handleSend}>
          {isStaff && !isClosed && (
            <div className="reply-modes" role="group" aria-label="Who can see it">
              <button type="button" aria-pressed={!isNote} onClick={() => setWantsNote(false)}>Reply to client</button>
              <button type="button" aria-pressed={isNote} onClick={() => setWantsNote(true)}>Internal note</button>
            </div>
          )}
          {isStaff && isClosed && (
            <p className="reply-closed">This ticket is closed. You can still add internal notes.</p>
          )}
          <textarea
            className="ui-input"
            rows={2}
            aria-label={isNote ? 'Internal note' : 'Reply'}
            placeholder={isNote ? 'Write a note for your team...' : 'Write a reply...'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            readOnly={sending}
          />
          <div className="reply-footer">
            <span>{hint}</span>
            <button type="submit" className={`ui-btn ui-btn-primary${isNote ? ' reply-save-note' : ''}`}
              disabled={sending || !text.trim()}>
              {sending ? 'Sending...' : isNote ? 'Save internal note' : 'Send reply'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
