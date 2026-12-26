import React from 'react';

/** A labelled input, or a select when it has children, with its hint and error message. */
export default function Field({ label, hint, error, name, children, ...props }) {
  const Control = children ? 'select' : 'input';
  const id = `field-${name}`;
  return (
    <div>
      <label className="field-label" htmlFor={id}>{label}</label>
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
      <Control
        id={id}
        name={name}
        className={`ui-input${error ? ' is-wrong' : ''}`}
        aria-invalid={Boolean(error)}
        aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined}
        {...props}
      >
        {children}
      </Control>
      {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  );
}
