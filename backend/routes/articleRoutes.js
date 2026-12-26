/**
 * Knowledge base. Everyone who is logged in can read published articles;
 * staff write them.
 */
const express = require('express');
const db = require('../config/database');
const { verifyToken, authorize } = require('../middleware/authMiddleware');
const {
  listArticles,
  getArticle,
  createArticle,
  updateArticle,
  deleteArticle,
} = require('../services/articleService');

const router = express.Router();

const LIMITS = { title: [5, 200], body: [20, 20000] };

const asyncRoute = (handler) => (req, res) =>
  handler(req, res).catch((err) => {
    console.error('Article error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  });
const fail = (res, status, message) => res.status(status).json({ success: false, message });

const canEdit = (req, article) =>
  ['Admin', 'Manager'].includes(req.role) ||
  (req.role === 'Engineer' && article.AuthorID === req.userId);

/** Returns { value } or { problem }. */
const readArticle = (body) => {
  const value = { isPublished: body.isPublished === true };
  for (const [field, [min, max]] of Object.entries(LIMITS)) {
    value[field] = typeof body[field] === 'string' ? body[field].trim() : '';
    if (value[field].length < min || value[field].length > max) {
      const name = field === 'title' ? 'Title' : 'Article text';
      return { problem: `${name} must be ${min} to ${max} characters` };
    }
  }
  return { value };
};

router.use(verifyToken);

router.get('/', asyncRoute(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 200) : '';
  const { articles, hasMore } = await listArticles(req, { search, limit, offset: (page - 1) * limit });
  res.json({ success: true, data: articles, page, hasMore });
}));

router.get('/:articleId', asyncRoute(async (req, res) => {
  const article = await getArticle(req, req.params.articleId);
  if (!article) return fail(res, 404, 'Article not found');

  const { SourceTicketID, AuthorID, ...data } = article;
  const editable = canEdit(req, article);
  return res.json({
    success: true,
    data: { ...data, CanEdit: editable, ...(editable && { SourceTicketID }) },
  });
}));

const staffOnly = authorize(['Admin', 'Manager', 'Engineer']);

router.post('/', staffOnly, asyncRoute(async (req, res) => {
  const { value, problem } = readArticle(req.body);
  if (problem) return fail(res, 400, problem);

  const sourceTicketId = req.body.sourceTicketId || null;
  if (sourceTicketId) {
    const result = await db.query(
      'SELECT AssignedTo FROM Tickets WHERE TicketID = ? AND IFNULL(IsDeleted, 0) = 0',
      [sourceTicketId]
    );
    const ticket = result.recordset[0];
    if (!ticket || (req.role === 'Engineer' && ticket.AssignedTo !== req.userId)) {
      return fail(res, 400, 'Ticket not found');
    }
  }

  const articleId = await createArticle({ ...value, authorId: req.userId, sourceTicketId });
  return res.status(201).json({ success: true, data: { ArticleID: articleId } });
}));

const loadEditable = async (req, res) => {
  const article = await getArticle(req, req.params.articleId);
  if (!article) {
    fail(res, 404, 'Article not found');
    return null;
  }
  if (!canEdit(req, article)) {
    fail(res, 403, 'Only the author, a Manager or an Admin can change this article');
    return null;
  }
  return article;
};

router.put('/:articleId', staffOnly, asyncRoute(async (req, res) => {
  const { value, problem } = readArticle(req.body);
  if (problem) return fail(res, 400, problem);
  const article = await loadEditable(req, res);
  if (!article) return undefined;

  await updateArticle(article.ArticleID, value);
  return res.json({ success: true, message: 'Article saved' });
}));

router.delete('/:articleId', staffOnly, asyncRoute(async (req, res) => {
  const article = await loadEditable(req, res);
  if (!article) return undefined;

  await deleteArticle(article.ArticleID);
  return res.json({ success: true, message: 'Article deleted' });
}));

module.exports = router;
