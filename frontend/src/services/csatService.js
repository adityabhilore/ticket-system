import api from './api';

/**
 * Submit CSAT rating for a ticket
 */
export const submitCSATRating = async (ticketId, rating, comment) => {
  return await api.post('/csat/submit', {
    ticketId,
    rating,
    comment,
  });
};

/**
 * Check if user can rate a ticket
 */
export const checkCanRate = async (ticketId) => {
  return await api.get(`/csat/can-rate/${ticketId}`);
};
