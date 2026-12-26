const { query } = require('../config/database');

// Words that say nothing about the problem, so they must not produce matches.
const COMMON_WORDS = new Set(
  `the and for are was were this that with from have has had not can cannot cant could will
   when what why how who where which you your our their there then than but its into out all any
   does did doing done please help need want get got after before while every some very just also
   issue issues problem problems error errors working work works`.split(/\s+/)
);
const MAX_WORDS = 10;

/** 'Reports not opening' becomes 'report* opening*': matches any of the words. */
const toSearchTerms = (text) => {
  const words = String(text || '').toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || [];
  const useful = [...new Set(words)].filter((word) => !COMMON_WORDS.has(word)).slice(0, MAX_WORDS);
  return useful.map((word) => `${word.replace(/(?<=\w{4})s$/, '')}*`).join(' ');
};

// Drafts can still hold details of one client's ticket, so few people see them.
const visibleTo = ({ userId, role }) => {
  if (role === 'Admin' || role === 'Manager') return { sql: '1 = 1', params: [] };
  if (role === 'Engineer') return { sql: '(a.IsPublished = 1 OR a.AuthorID = ?)', params: [userId] };
  return { sql: 'a.IsPublished = 1', params: [] };
};

/**
 * Articles the user may see: best match first, or newest first without a search.
 */
const listArticles = async (user, { search = '', limit, offset }) => {
  const visible = visibleTo(user);
  const terms = toSearchTerms(search);
  // Nothing useful to look for, for example "help": look in the titles as typed.
  const literal = !terms && search.trim();

  let where = visible.sql;
  const params = [];
  let score = '0';
  if (terms) {
    score = `MATCH(a.Title) AGAINST(? IN BOOLEAN MODE) * 3
             + MATCH(a.Title, a.Body) AGAINST(? IN BOOLEAN MODE)`;
    params.push(terms, terms);
  }
  params.push(...visible.params);
  if (terms) {
    where += ' AND MATCH(a.Title, a.Body) AGAINST(? IN BOOLEAN MODE)';
    params.push(terms);
  } else if (literal) {
    where += ' AND INSTR(a.Title, ?) > 0';
    params.push(literal);
  }

  const result = await query(
    `SELECT a.ArticleID, a.Title, LEFT(a.Body, 200) AS Excerpt, a.IsPublished, a.UpdatedAt,
            u.Name AS AuthorName, ${score} AS Score
     FROM Articles a
     JOIN Users u ON u.UserID = a.AuthorID
     WHERE ${where}
     ORDER BY Score DESC, a.UpdatedAt DESC, a.ArticleID DESC
     LIMIT ? OFFSET ?`,
    [...params, limit + 1, offset] // one extra row shows whether there is more
  );
  const rows = result.recordset.map(({ Score, ...article }) => article);
  return { articles: rows.slice(0, limit), hasMore: rows.length > limit };
};

const getArticle = async (user, articleId) => {
  const visible = visibleTo(user);
  const result = await query(
    `SELECT a.*, u.Name AS AuthorName
     FROM Articles a
     JOIN Users u ON u.UserID = a.AuthorID
     WHERE a.ArticleID = ? AND ${visible.sql}`,
    [articleId, ...visible.params]
  );
  return result.recordset[0] || null;
};

const createArticle = async ({ title, body, isPublished, authorId, sourceTicketId }) => {
  const result = await query(
    'INSERT INTO Articles (Title, Body, IsPublished, AuthorID, SourceTicketID) VALUES (?, ?, ?, ?, ?)',
    [title, body, isPublished, authorId, sourceTicketId]
  );
  return result[0].insertId;
};

const updateArticle = (articleId, { title, body, isPublished }) =>
  query('UPDATE Articles SET Title = ?, Body = ?, IsPublished = ? WHERE ArticleID = ?', [
    title,
    body,
    isPublished,
    articleId,
  ]);

const deleteArticle = (articleId) => query('DELETE FROM Articles WHERE ArticleID = ?', [articleId]);

module.exports = { listArticles, getArticle, createArticle, updateArticle, deleteArticle };
