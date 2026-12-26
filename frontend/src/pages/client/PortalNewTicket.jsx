import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api';
import useResponseTimes from '../../hooks/useResponseTimes';
import FilePicker from '../../components/ui/FilePicker';
import ArticleSuggestions from '../../components/ArticleSuggestions';
import { PriorityLabel } from '../../components/ui/TicketLabels';
import { BackButton } from '../../components/ui/TicketPageParts';
import { notify } from '../../components/ui/Feedback';
import { uploadAttachments } from '../../services/attachmentService';
import { addIssueType } from '../../utils/ticketText';

const PRIORITIES = [
  { id: '1', name: 'Critical', text: 'Nobody can work, or a key service is down' },
  { id: '2', name: 'High', text: 'An important feature does not work' },
  { id: '3', name: 'Medium', text: 'A problem, but we can still work' },
  { id: '4', name: 'Low', text: 'A question or an idea' },
];

const ISSUE_TYPES = [
  { id: 'login', name: 'Login / Access Issue', ask: ['the error message', 'if it is one person or everyone', 'when it started'] },
  { id: 'payment', name: 'Payment / Billing Issue', ask: ['the transaction ID', 'how you paid', 'the amount you expected and the amount you see'] },
  { id: 'reports', name: 'Reports / Analytics Issue', ask: ['which report', 'the dates you chose', 'if viewing or downloading fails'] },
  { id: 'performance', name: 'Slow Performance', ask: ['which page is slow', 'how long it takes', 'if it is always slow or only sometimes'] },
  { id: 'data', name: 'Data Mismatch / Missing Data', ask: ['what is missing or wrong', 'the record numbers', 'what you expected'] },
  { id: 'permission', name: 'Permission / Role Issue', ask: ['which user', 'what they cannot do', 'the error message'] },
  { id: 'integration', name: 'Integration / API Issue', ask: ['which integration', 'the error code', 'when it last worked'] },
  { id: 'feature', name: 'Feature Request', ask: ['what problem it solves', 'who needs it', 'how it should work'] },
  { id: 'help', name: 'General Help', ask: ['what you want to do', 'where you are stuck', 'what you have tried'] },
  { id: 'other', name: 'Other' },
];
const ASK_ANYONE = ['what happened', 'when it started', 'any error message', 'what you expected'];

const COMMON_PROBLEMS = [
  'Cannot login to system',
  'Payment processing error',
  'Reports not generating',
  'Dashboard loading slow',
  'Data export failure',
  'User permission issue',
];

const EMPTY = { title: '', description: '', priorityId: '3', category: '', customIssueType: '', productId: '' };

const readDraft = (key) => {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(key)) };
  } catch (err) {
    return EMPTY;
  }
};

const getErrors = ({ title, description, category, customIssueType }) => ({
  ...(category === 'other' && !customIssueType.trim() && { customIssueType: 'Please write the type of issue.' }),
  ...(title.trim().length < 5 && { title: 'Please write a title of at least 5 characters.' }),
  ...(description.trim().length < 10 && { description: 'Please describe the problem in at least 10 characters.' }),
});

const FieldError = ({ id, text }) => (text ? <p className="field-error" id={id} role="alert">{text}</p> : null);

export default function PortalNewTicket() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const responseTimes = useResponseTimes();
  const formRef = useRef(null);
  const isSending = useRef(false); // `sending` changes too late to stop a fast double click

  // One draft per user, because people can share a computer
  const draftKey = `newTicketDraft:${user?.userId || user?.UserID || user?.id}`;
  const [form, setForm] = useState(() => readDraft(draftKey));
  const [hasOldDraft, setHasOldDraft] = useState(() => Boolean(form.title || form.description));
  const [files, setFiles] = useState([]);
  const [products, setProducts] = useState([]);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    localStorage.removeItem('newTicketDraft'); // the old draft, shared by every user
  }, []);

  useEffect(() => {
    if (!user?.companyId) return;
    api.get(`/products/company/${user.companyId}`)
      .then((res) => setProducts(res.data?.data || []))
      .catch((err) => console.error('Failed to load products:', err)); // the product is optional
  }, [user?.companyId]);

  const update = (changes) => {
    const next = { ...form, ...changes };
    setForm(next);
    localStorage.setItem(draftKey, JSON.stringify(next));
    // Only clears messages while typing. New ones appear after pressing the button.
    const stillWrong = getErrors(next);
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([name]) => stillWrong[name])));
  };

  const startAgain = () => {
    localStorage.removeItem(draftKey);
    setForm(EMPTY);
    setErrors({});
    setHasOldDraft(false);
  };

  const handleSolved = () => {
    localStorage.removeItem(draftKey);
    notify.success('Glad that helped. No ticket was created.');
    navigate('/client');
  };

  const issueType = ISSUE_TYPES.find(({ id }) => id === form.category);
  // A draft can hold a product that the company no longer has
  const productId = products.some((product) => String(product.ProductID) === form.productId) ? form.productId : '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSending.current) return;
    const found = getErrors(form);
    setErrors(found);
    setFailure('');
    const [firstWrong] = Object.keys(found);
    if (firstWrong) {
      formRef.current.elements[firstWrong].focus();
      return;
    }

    isSending.current = true;
    setSending(true);
    try {
      const typeName = form.category === 'other' ? form.customIssueType.trim() : issueType?.name;
      const { ticketId } = (await api.post('/tickets', {
        title: form.title.trim(),
        description: addIssueType(typeName, form.description.trim()),
        priorityId: Number(form.priorityId),
        productId: productId ? Number(productId) : null,
      })).data;
      localStorage.removeItem(draftKey);

      // The ticket exists now, so a failed upload must not look like a failed ticket.
      const filesFailed = files.length > 0
        && await uploadAttachments(ticketId, files).then(() => false, () => true);
      navigate(`/client/tickets/${ticketId}`, { replace: true, state: { raised: { filesFailed } } });
    } catch (err) {
      setFailure(err?.response?.data?.message || 'Could not send your ticket. Your text is still here, please try again.');
      isSending.current = false;
      setSending(false);
    }
  };

  /** Shared props of a text field, with its error message connected to it. */
  const field = (name) => ({
    id: `ticket-${name}`,
    name,
    className: `ui-input${errors[name] ? ' is-wrong' : ''}`,
    value: form[name],
    readOnly: sending,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
    onChange: (e) => update({ [name]: e.target.value }),
  });

  return (
    <div className="portal-page">
      <BackButton onClick={() => navigate('/client/tickets')}>Back to My Tickets</BackButton>
      <div className="portal-page-header">
        <div>
          <h1 className="portal-page-title">Raise a ticket</h1>
          <p className="portal-page-sub">Tell us what went wrong and how urgent it is</p>
        </div>
      </div>

      <div className="split-layout">
        <form ref={formRef} className="ticket-card ticket-form" onSubmit={handleSubmit} noValidate>
          {hasOldDraft && (
            <div className="ui-notice">
              We kept what you wrote last time.{' '}
              <button type="button" className="row-action" onClick={startAgain}>Start again</button>
            </div>
          )}

          <div className="ticket-form-row">
            <div>
              <label className="field-label" htmlFor="ticket-category">Issue type <span>(optional)</span></label>
              <select id="ticket-category" className="ui-input" value={form.category} disabled={sending}
                onChange={(e) => update({ category: e.target.value })}>
                <option value="">Choose a type</option>
                {ISSUE_TYPES.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
            {products.length > 0 && (
              <div>
                <label className="field-label" htmlFor="ticket-product">Product <span>(optional)</span></label>
                <select id="ticket-product" className="ui-input" value={productId} disabled={sending}
                  onChange={(e) => update({ productId: e.target.value })}>
                  <option value="">Choose a product</option>
                  {products.map((product) => (
                    <option key={product.ProductID} value={product.ProductID}>
                      {product.ProductName}{product.ProductVersion && ` v${product.ProductVersion}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {form.category === 'other' && (
            <div>
              <label className="field-label" htmlFor="ticket-customIssueType">What type of issue is it?</label>
              <input type="text" maxLength={100} {...field('customIssueType')} />
              <FieldError id="customIssueType-error" text={errors.customIssueType} />
            </div>
          )}

          <div>
            <label className="field-label" htmlFor="ticket-title">Title</label>
            <input type="text" maxLength={200} placeholder="The problem in one line" {...field('title')} />
            <FieldError id="title-error" text={errors.title} />
            {!form.title && (
              <div className="ticket-form-common">
                <span>Common problems:</span>
                {COMMON_PROBLEMS.map((title) => (
                  <button key={title} type="button" className="ticket-quick" disabled={sending}
                    onClick={() => { update({ title }); formRef.current.elements.description.focus(); }}>
                    {title}
                  </button>
                ))}
              </div>
            )}
          </div>

          <ArticleSuggestions text={form.title} onSolved={handleSolved} />

          <div>
            <label className="field-label" htmlFor="ticket-description">Description</label>
            <p className="field-hint">It helps to tell us {(issueType?.ask || ASK_ANYONE).join(', ')}.</p>
            <textarea rows={7} {...field('description')} />
            <FieldError id="description-error" text={errors.description} />
          </div>

          <div role="group" aria-labelledby="ticket-files">
            <div className="field-label" id="ticket-files">Screenshots or files <span>(optional)</span></div>
            <FilePicker files={files} onChange={setFiles} disabled={sending} />
          </div>

          <fieldset className="ticket-priorities" disabled={sending}>
            <legend className="field-label">How urgent is it?</legend>
            {PRIORITIES.map(({ id, name, text }) => (
              <label key={id} className={form.priorityId === id ? 'is-selected' : ''}>
                <input type="radio" name="priorityId" value={id} checked={form.priorityId === id}
                  onChange={() => update({ priorityId: id })} />
                <span>
                  <PriorityLabel priority={name} />
                  <span className="ticket-priority-text">{text}</span>
                  {responseTimes[name] && (
                    <span className="ticket-priority-time">We aim to solve it in {responseTimes[name]}</span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>

          {failure && <p className="field-error" role="alert">{failure}</p>}
          <div className="ticket-form-actions">
            <button type="button" className="ui-btn" disabled={sending} onClick={() => navigate('/client/tickets')}>
              Cancel
            </button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={sending}>
              {sending ? 'Sending...' : 'Raise ticket'}
            </button>
          </div>
        </form>

        <aside className="ticket-card">
          <h2>What happens next</h2>
          <ol className="ticket-next">
            <li>Your ticket goes to an engineer.</li>
            <li>You talk with the engineer on the ticket page.</li>
            <li>You get a notification for every reply and change of status.</li>
          </ol>
        </aside>
      </div>
    </div>
  );
}
