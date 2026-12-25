import React, { useEffect, useRef, useState } from 'react';

/**
 * In-app messages and confirmations, in place of the browser's notify.error() and
 * confirm(). <FeedbackHost /> is mounted once in App; call these from anywhere.
 */
let host = null;
let nextId = 1;

export const notify = {
  success: (message) => host?.addToast(message, 'success'),
  error: (message) => host?.addToast(message, 'error'),
};

/** Resolves to true when the person confirms. */
export const confirmAction = (options) =>
  new Promise((resolve) => {
    if (!host) resolve(false);
    else host.ask({ ...options, resolve });
  });

export default function FeedbackHost() {
  const [toasts, setToasts] = useState([]);
  const [question, setQuestion] = useState(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    const removeToast = (id) => setToasts((prev) => prev.filter((toast) => toast.id !== id));
    host = {
      addToast: (message, tone) => {
        const id = nextId++;
        setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
        setTimeout(() => removeToast(id), tone === 'error' ? 7000 : 4000);
      },
      ask: setQuestion,
      removeToast,
    };
    return () => { host = null; };
  }, []);

  useEffect(() => {
    if (question) dialogRef.current?.showModal();
  }, [question]);

  const answer = (value) => {
    question.resolve(value);
    dialogRef.current?.close();
    setQuestion(null);
  };

  return (
    <>
      <div className="ui-toasts" role="status" aria-live="polite">
        {toasts.map(({ id, message, tone }) => (
          <div key={id} className={`ui-toast ui-toast-${tone}`}>
            <span>{message}</span>
            <button type="button" aria-label="Dismiss" onClick={() => host?.removeToast(id)}>×</button>
          </div>
        ))}
      </div>

      {question && (
        <dialog
          ref={dialogRef}
          className="ui-dialog"
          aria-labelledby="ui-dialog-title"
          onCancel={(event) => { event.preventDefault(); answer(false); }}
        >
          <h2 id="ui-dialog-title">{question.title}</h2>
          {question.message && <p>{question.message}</p>}
          <div className="ui-dialog-actions">
            <button type="button" className="ui-btn" onClick={() => answer(false)}>Cancel</button>
            <button type="button" className="ui-btn ui-btn-danger" onClick={() => answer(true)}>
              {question.confirmLabel}
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
