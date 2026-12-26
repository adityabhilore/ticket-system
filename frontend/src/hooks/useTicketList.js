import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { notify } from '../components/ui/Feedback';

const PAGE_SIZE = 25;
export const FILTER_KEYS = ['search', 'status', 'priority', 'company', 'engineer', 'overdue', 'days', 'sort'];

/**
 * A ticket list that is searched, filtered and sorted by the server.
 * The filters live in the page address, so a filtered list can be linked to
 * and is still there after going back.
 */
export default function useTicketList(endpoint) {
  const [params, setParams] = useSearchParams();
  const [tickets, setTickets] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const latestRequest = useRef(0);

  const address = params.toString();
  const filters = useMemo(() => {
    const current = new URLSearchParams(address);
    return Object.fromEntries(FILTER_KEYS.map((key) => [key, current.get(key) || '']));
  }, [address]);

  const load = useCallback(async (targetPage) => {
    latestRequest.current += 1;
    const request = latestRequest.current;
    const more = targetPage > 1;
    setLoading(!more);
    setLoadingMore(more);
    try {
      const chosen = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
      const { data } = await api.get(endpoint, { params: { ...chosen, page: targetPage, limit: PAGE_SIZE } });
      // A slow answer to an older search must not replace a newer one
      if (request !== latestRequest.current) return;
      setTickets((shown) => {
        if (!more) return data.data;
        const known = new Set(shown.map((ticket) => ticket.TicketID));
        return [...shown, ...data.data.filter((ticket) => !known.has(ticket.TicketID))];
      });
      setTotal(data.total);
      setHasMore(data.hasMore);
      setPage(targetPage);
      setFailed(false);
    } catch (err) {
      if (request !== latestRequest.current) return;
      if (more) notify.error('Could not load more tickets. Please try again.');
      else setFailed(true);
    }
    setLoading(false);
    setLoadingMore(false);
  }, [endpoint, filters]);

  useEffect(() => {
    load(1);
    return () => { latestRequest.current += 1; };
  }, [load]);

  /** Change some filters, for example { status: 'Open' }. An empty value removes one. */
  const setFilters = (changes) => {
    const next = new URLSearchParams(address);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setParams(next, { replace: true });
  };

  return {
    tickets,
    total,
    filters,
    setFilters,
    clearFilters: () => setFilters(Object.fromEntries(FILTER_KEYS.map((key) => [key, '']))),
    isFiltered: FILTER_KEYS.some((key) => key !== 'sort' && filters[key]),
    /** Pass as router state when opening a ticket, so its Back button returns to this list. */
    linkState: { listSearch: address ? `?${address}` : '' },
    loading,
    failed,
    reload: () => load(1),
    hasMore,
    loadingMore,
    loadMore: () => { if (!loadingMore) load(page + 1); },
  };
}
