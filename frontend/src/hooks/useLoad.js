import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';

/**
 * Loads one or more addresses together. `data` holds their answers in the same
 * order and is null until all have arrived. `problem` is for <TicketProblem />.
 */
export default function useLoad(urls, notFound = 'Not found') {
  const address = urls.join('\n');
  const [state, setState] = useState({ address, data: null, problem: null });
  const latest = useRef(0);

  const load = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    let result;
    try {
      const answers = await Promise.all(address.split('\n').map((url) => api.get(url)));
      result = { data: answers.map((answer) => answer.data.data), problem: null };
    } catch (err) {
      const missing = err?.response?.status === 404;
      result = {
        data: null,
        problem: { text: missing ? notFound : 'Could not load this page.', canRetry: !missing },
      };
    }
    if (request === latest.current) setState({ address, ...result });
  }, [address, notFound]);

  useEffect(() => {
    load();
    return () => { latest.current += 1; };
  }, [load]);

  // Never show what belongs to the previous address
  const { data, problem } = state.address === address ? state : { data: null, problem: null };
  return { data, problem, reload: load };
}
