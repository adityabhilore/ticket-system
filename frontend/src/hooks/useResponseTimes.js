import { useEffect, useState } from 'react';
import api from '../services/api';

/** Response times set by the Admin, by priority name: { Critical: '3 hours', ... } */
export default function useResponseTimes() {
  const [times, setTimes] = useState({});

  useEffect(() => {
    let active = true;
    api.get('/tickets/priorities')
      .then((res) => {
        if (!active) return;
        const entries = (res.data?.data || []).map(({ Name, SLAHours }) => [
          Name,
          `${SLAHours} hour${Number(SLAHours) === 1 ? '' : 's'}`,
        ]);
        setTimes(Object.fromEntries(entries));
      })
      .catch((err) => console.error('Failed to load response times:', err));
    return () => { active = false; };
  }, []);

  return times;
}
