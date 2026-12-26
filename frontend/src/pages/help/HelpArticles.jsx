import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import useHelpPath from '../../hooks/useHelpPath';
import { listArticles } from '../../services/articleService';
import { notify } from '../../components/ui/Feedback';

export default function HelpArticles() {
  const { user } = useAuth();
  const helpPath = useHelpPath();
  const isStaff = user?.role !== 'Client';
  const [search, setSearch] = useState('');
  // null while the first page for this search is loading
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { data, hasMore } = await listArticles({ search });
        if (cancelled) return;
        setResult({ articles: data, hasMore, page: 1, search });
        setFailed(false);
      } catch (err) {
        if (!cancelled) setFailed(true);
      }
    }, search ? 300 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [search]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const page = result.page + 1;
      const { data, hasMore } = await listArticles({ search: result.search, page });
      // Ignore the answer if another search finished in the meantime.
      setResult((prev) => (prev === result
        ? { ...prev, articles: [...prev.articles, ...data], hasMore, page }
        : prev));
    } catch (err) {
      notify.error('Could not load more articles');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="portal-page">
      <div className="portal-page-header">
        <div>
          <h1 className="portal-page-title">Help articles</h1>
          <p className="portal-page-sub">Answers to common problems</p>
        </div>
        {isStaff && <Link to={`${helpPath}/new`} className="ui-btn ui-btn-primary">Write an article</Link>}
      </div>

      <input
        type="search"
        className="ui-input help-search"
        aria-label="Search help articles"
        placeholder="Search, for example: reset password"
        maxLength={200}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />

      {failed && <p role="alert">Could not load the articles. Refresh the page to try again.</p>}
      {!failed && !result && <p className="help-empty">Loading articles...</p>}
      {!failed && result?.articles.length === 0 && (
        <p className="help-empty">
          {result.search
            ? 'No articles match your search. Try other words.'
            : `No help articles yet.${isStaff ? ' Write the first one, or start from a resolved ticket.' : ''}`}
        </p>
      )}
      {!failed && result?.articles.length > 0 && (
        <ul className="help-list">
          {result.articles.map((article) => (
            <li key={article.ArticleID}>
              <Link to={`${helpPath}/${article.ArticleID}`}>
                <span className="help-list-title">
                  {article.Title}
                  {!article.IsPublished && <span className="help-draft">Draft</span>}
                </span>
                <span className="help-list-excerpt">{article.Excerpt}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!failed && result?.hasMore && (
        <button type="button" className="ui-btn" onClick={loadMore} disabled={loadingMore}>
          {loadingMore ? 'Loading...' : 'Show more'}
        </button>
      )}
    </div>
  );
}
