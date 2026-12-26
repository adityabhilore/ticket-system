import api from './api';

/** Returns { data, hasMore }. */
export const listArticles = async ({ search = '', page = 1, limit = 20 } = {}) =>
  (await api.get('/articles', { params: { search, page, limit } })).data;

export const getArticle = async (id) => (await api.get(`/articles/${id}`)).data.data;

export const createArticle = async (article) => (await api.post('/articles', article)).data.data.ArticleID;

export const updateArticle = (id, article) => api.put(`/articles/${id}`, article);

export const deleteArticle = (id) => api.delete(`/articles/${id}`);
