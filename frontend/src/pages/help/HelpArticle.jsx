import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import useHelpPath from '../../hooks/useHelpPath';
import { deleteArticle, getArticle } from '../../services/articleService';
import { confirmAction, notify } from '../../components/ui/Feedback';

export default function HelpArticle() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const helpPath = useHelpPath();
  const [article, setArticle] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setArticle(null);
    setError('');
    getArticle(id)
      .then((data) => { if (!cancelled) setArticle(data); })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.response?.status === 404
          ? 'This article does not exist or is no longer available.'
          : 'Could not load this article. Refresh the page to try again.');
      });
    return () => { cancelled = true; };
  }, [id]);

  const handleDelete = async () => {
    const confirmed = await confirmAction({
      title: 'Delete this article?',
      message: 'It will be removed for everyone. To only hide it from clients, edit it and make it a draft.',
      confirmLabel: 'Delete article',
    });
    if (!confirmed) return;
    try {
      await deleteArticle(id);
      notify.success('Article deleted');
      navigate(helpPath);
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Could not delete the article');
    }
  };

  const ticketPath = user?.role === 'Admin' ? '/admin/tickets' : '/tickets';

  return (
    <div className="portal-page">
      <Link to={helpPath} className="page-back">‹ Back to help articles</Link>
      {error && <p role="alert">{error}</p>}
      {!error && !article && <p className="help-empty">Loading article...</p>}
      {article && (
        <article className="portal-card help-article">
          <div className="portal-page-header">
            <div>
              <h1 className="portal-page-title">{article.Title}</h1>
              <p className="portal-page-sub">
                {!article.IsPublished && <span className="help-draft">Draft</span>}
                {article.AuthorName} · Updated{' '}
                {new Date(article.UpdatedAt).toLocaleDateString('en-IN', {
                  day: 'numeric', month: 'long', year: 'numeric' })}
                {article.SourceTicketID && (
                  <> · <Link to={`${ticketPath}/${article.SourceTicketID}`}>From ticket #{article.SourceTicketID}</Link></>
                )}
              </p>
            </div>
            {article.CanEdit && (
              <div className="page-actions">
                <Link to={`${helpPath}/${id}/edit`} className="ui-btn">Edit</Link>
                <button type="button" className="ui-btn help-delete" onClick={handleDelete}>Delete</button>
              </div>
            )}
          </div>
          <div className="help-body">{article.Body}</div>
          {user?.role === 'Client' && (
            <p className="help-more">
              Still need help? <Link to="/client/tickets/new">Raise a ticket</Link>
            </p>
          )}
        </article>
      )}
    </div>
  );
}
