import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';
import useLiveData from './useLiveData';

/**
 * One ticket with its comments and activity, kept up to date. `ticket` is null
 * until the first load; later loads update it in place, so the scroll position
 * and a half-written reply are kept.
 */
export default function useTicket(id) {
  const [data, setData] = useState({ ticket: null, comments: [], auditLogs: [] });
  const [error, setError] = useState('');
  const [lostAccess, setLostAccess] = useState(false);

  const load = useCallback(async () => {
    try {
      setData((await api.get(`/tickets/${id}`)).data.data);
      setError('');
      setLostAccess(false);
    } catch (err) {
      const noAccess = [403, 404].includes(err?.response?.status);
      if (noAccess) setLostAccess(true);
      setError(noAccess
        ? 'Ticket not found or access denied'
        : 'Could not load this ticket. Please try again.');
    }
  }, [id]);

  useLiveData(load, ['notifications:changed']);

  // Not every change sends a notification, so also catch up on returning to this tab
  useEffect(() => {
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  // Something to show instead of the ticket. A failed refresh keeps the ticket on screen.
  const problem = error && (!data.ticket || lostAccess) ? { text: error, canRetry: !lostAccess } : null;
  return { ...data, problem, load };
}
