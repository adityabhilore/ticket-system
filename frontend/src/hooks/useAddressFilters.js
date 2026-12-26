import { useSearchParams } from 'react-router-dom';

/** Filters kept in the page address, so they are still there after going back. */
export default function useAddressFilters(keys) {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(keys.map((key) => [key, params.get(key) || '']));

  /** An empty value removes a filter. */
  const setFilters = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setParams(next, { replace: true });
  };

  return {
    filters,
    setFilters,
    clearFilters: () => setFilters(Object.fromEntries(keys.map((key) => [key, '']))),
    isFiltered: keys.some((key) => filters[key]),
  };
}
