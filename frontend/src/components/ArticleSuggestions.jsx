import React, { useEffect, useState } from 'react';
import { getArticle, listArticles } from '../services/articleService';

const MIN_LENGTH = 5;

function Suggestion({ article, onSolved }) {
  const [body, setBody] = useState('');

  const load = async (event) => {
    if (!event.currentTarget.open || body) return;
    try {
      setBody((await getArticle(article.ArticleID)).Body);
    } catch (err) {
      setBody('Could not load this article.');
    }
  };

  return (
    <details onToggle={load}>
      <summary>{article.Title}</summary>
      <div className="help-body">{body || 'Loading...'}</div>
      <button type="button" className="ui-btn" onClick={onSolved}>This solved my problem</button>
    </details>
  );
}

/** Help articles that match what is being typed. Opens in place, so the form is kept. */
export default function ArticleSuggestions({ text, onSolved }) {
  const [articles, setArticles] = useState([]);
  const search = text.trim();

  useEffect(() => {
    if (search.length < MIN_LENGTH) {
      setArticles([]);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      listArticles({ search, limit: 3 })
        .then(({ data }) => { if (!cancelled) setArticles(data); })
        .catch(() => { if (!cancelled) setArticles([]); }); // only a hint, so no error
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [search]);

  return (
    <div aria-live="polite">
      {articles.length > 0 && (
        <div className="help-suggestions">
          <strong>These articles may solve it now</strong>
          {articles.map((article) => (
            <Suggestion key={article.ArticleID} article={article} onSolved={onSolved} />
          ))}
        </div>
      )}
    </div>
  );
}
