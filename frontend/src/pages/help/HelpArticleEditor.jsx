import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import useHelpPath from '../../hooks/useHelpPath';
import { createArticle, getArticle, updateArticle } from '../../services/articleService';
import { notify } from '../../components/ui/Feedback';

/** New article, or an existing one when the address has an id. */
export default function HelpArticleEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const helpPath = useHelpPath();
  // Filled in by "Write help article" on a ticket
  const { state: fromTicket } = useLocation();
  const [form, setForm] = useState(id ? null : {
    title: fromTicket?.title || '',
    body: fromTicket?.body || '',
    isPublished: false,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [allowed, setAllowed] = useState(true);

  useEffect(() => {
    if (!id) return;
    getArticle(id)
      .then((article) => {
        setAllowed(article.CanEdit);
        setForm({ title: article.Title, body: article.Body, isPublished: Boolean(article.IsPublished) });
      })
      .catch(() => setError('Could not load this article.'));
  }, [id]);

  if (!allowed) return <Navigate to={`${helpPath}/${id}`} replace />;

  const save = async (isPublished) => {
    setError('');
    setSaving(true);
    try {
      const article = { title: form.title, body: form.body, isPublished };
      let articleId = id;
      if (id) await updateArticle(id, article);
      else articleId = await createArticle({ ...article, sourceTicketId: fromTicket?.ticketId });
      notify.success(isPublished ? 'Article published' : 'Draft saved');
      navigate(`${helpPath}/${articleId}`, { replace: true });
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not save the article. Please try again.');
      setSaving(false);
    }
  };

  return (
    <div className="portal-page">
      <Link to={id ? `${helpPath}/${id}` : helpPath} className="page-back">‹ Back</Link>
      <div className="portal-page-header">
        <h1 className="portal-page-title">{id ? 'Edit article' : 'Write an article'}</h1>
      </div>
      {error && <p role="alert" className="help-error">{error}</p>}
      {form && (
        <form className="portal-card help-form" onSubmit={(event) => { event.preventDefault(); save(true); }}>
          {fromTicket?.ticketId && !id && (
            <p className="help-notice">
              Filled in from ticket #{fromTicket.ticketId}. Rewrite it so it helps anyone with the same problem.
            </p>
          )}
          <label htmlFor="article-title">Title</label>
          <input
            id="article-title"
            className="ui-input"
            value={form.title}
            minLength={5}
            maxLength={200}
            required
            placeholder="The problem, in the words a client would use"
            onChange={(event) => setForm({ ...form, title: event.target.value })}
          />
          <label htmlFor="article-body">Article</label>
          <textarea
            id="article-body"
            className="ui-input"
            rows={16}
            value={form.body}
            minLength={20}
            maxLength={20000}
            required
            placeholder="What causes it, and the steps to fix it"
            onChange={(event) => setForm({ ...form, body: event.target.value })}
          />
          <p className="help-notice">
            Clients of every company can read published articles. Remove names, email addresses,
            passwords and other private details first.
          </p>
          <div className="page-actions">
            <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
              {form.isPublished ? 'Save changes' : 'Publish'}
            </button>
            <button type="button" className="ui-btn" disabled={saving} onClick={() => save(false)}>
              {form.isPublished ? 'Unpublish and save as draft' : 'Save draft'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
