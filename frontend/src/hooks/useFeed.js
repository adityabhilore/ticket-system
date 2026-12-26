import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { notify } from '../components/ui/Feedback';
import useLiveData from './useLiveData';

const PART = 25;
const MOST = 100; // the server sends no more at once

/**
 * A list from the server, newest first, that is extended with `loadMore` and
 * refreshed when one of the live `events` arrives. `items` is null while loading.
 *
 * @param {string} url
 * @param {string} idKey name of the ID, which must be higher for newer rows
 * @param {object} filters sent to the server; empty ones are left out
 */
export default function useFeed(url, idKey, filters, events) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
  const address = `${url}?${query}`;
  const [state, setState] = useState({ address, items: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const current = useRef();
  current.current = state;
  const latest = useRef(0);

  const fetchPart = useCallback(async (extra) => {
    const { data } = await api.get(`${address}&${new URLSearchParams(extra)}`);
    return data;
  }, [address]);

  /** Load the newest rows again, keeping older ones that were already shown. */
  const reload = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    const shown = current.current.address === address ? current.current.items || [] : [];
    try {
      const { data, ...rest } = await fetchPart({ limit: Math.min(Math.max(shown.length, PART), MOST) });
      if (request !== latest.current) return;
      const lastId = data.length > 0 ? data[data.length - 1][idKey] : 0;
      const older = rest.hasMore ? shown.filter((item) => item[idKey] < lastId) : [];
      setState({
        ...rest, address, items: [...data, ...older], failed: false,
        hasMore: older.length > 0 ? current.current.hasMore : rest.hasMore,
      });
    } catch (err) {
      // Rows that are already on screen are better than an error
      if (request === latest.current && shown.length === 0) setState({ address, items: null, failed: true });
    }
  }, [address, fetchPart, idKey]);

  useEffect(() => {
    reload();
    return () => { latest.current += 1; };
  }, [reload]);
  useLiveData(reload, events, false);

  const loadMore = async () => {
    const { items } = current.current;
    setLoadingMore(true);
    try {
      const { data, hasMore } = await fetchPart({ limit: PART, before: items[items.length - 1][idKey] });
      setState((now) => {
        if (now.address !== address) return now;
        const known = new Set(now.items.map((item) => item[idKey]));
        return { ...now, items: [...now.items, ...data.filter((item) => !known.has(item[idKey]))], hasMore };
      });
    } catch (err) {
      notify.error('Could not load more. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  // Never show what belongs to other filters
  const shown = state.address === address ? state : { items: null };
  return { ...shown, reload, loadMore, loadingMore };
}
