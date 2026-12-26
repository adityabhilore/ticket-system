import React from 'react';
import Field from './ui/Field';
import '../styles/auth.css';

const STORY = [
  ['9:12', 'Meera reports the problem'],
  ['9:20', 'Arjun starts working on it'],
  ['10:05', 'The printer works again'],
];

/**
 * The page for signing in and for resetting a password: a paper ticket with the
 * form on it. `torn` tears off its stub, which happens after signing in.
 */
export default function AuthTicket({ title, sub, torn = false, children }) {
  return (
    <main className={`auth-page${torn ? ' is-torn' : ''}`}>
      <div className="auth-ticket">
        <section className="auth-main">
          <div className="auth-brand">
            <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M3 5h18a1 1 0 0 1 1 1v3.5a2.5 2.5 0 0 0 0 5V18a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-3.5a2.5 2.5 0 0 0 0-5V6a1 1 0 0 1 1-1z" />
              <path d="M15 7v10" stroke="#fff" strokeWidth="1.6" strokeDasharray="2 2" />
            </svg>
            TicketDesk
          </div>
          <h1>{title}</h1>
          <p className="auth-sub">{sub}</p>
          {children}
        </section>

        <aside className="auth-stub">
          <p className="auth-headline"><span>Raise a ticket.</span> <span>Get it fixed.</span></p>
          {/* A made-up example, so it says nothing to a screen reader */}
          <div className="auth-story" aria-hidden="true">
            <p className="auth-story-title">Printer on floor 2 will not print</p>
            <ol>
              {STORY.map(([time, text]) => <li key={time}><time>{time}</time>{text}</li>)}
            </ol>
            <span className="auth-stamp">Resolved</span>
          </div>
        </aside>
      </div>
    </main>
  );
}

/** A password field with a button to show what was typed. */
export function PasswordField(props) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="auth-password">
      <Field {...props} type={visible ? 'text' : 'password'} />
      <button type="button" className="auth-link" aria-pressed={visible} onClick={() => setVisible(!visible)}>
        {visible ? 'Hide' : 'Show'}<span className="sr-only"> password</span>
      </button>
    </div>
  );
}
