import { useEffect, useRef } from 'react';
import socket from '../services/realtime';

const FALLBACK_MS = 30000;

/**
 * Runs `load` now, and again when one of the live `events` arrives. Also runs
 * after connecting, to catch up on anything missed, and every 30 seconds while
 * there is no live connection.
 *
 * @param {function} load called with the event's payload, or nothing
 * @param {string[]} events
 * @param {boolean} runNow set to false if the page does its own first load
 */
export default function useLiveData(load, events, runNow = true) {
  const latest = useRef(load);
  latest.current = load;
  const eventKey = events.join(' ');

  useEffect(() => {
    let stopped = false;
    let running = false;
    let queued = null;

    // One at a time, so an older answer can never replace a newer one.
    const run = async (payload) => {
      queued = { payload };
      if (running) return;
      running = true;
      while (queued && !stopped) {
        const { payload: next } = queued;
        queued = null;
        try {
          await latest.current(next);
        } catch (err) {
          console.error('Live update failed:', err);
        }
      }
      running = false;
    };

    const names = eventKey.split(' ');
    const onConnect = () => run();
    names.forEach((name) => socket.on(name, run));
    socket.on('connect', onConnect);
    const fallback = setInterval(() => {
      if (!socket.connected) run();
    }, FALLBACK_MS);
    if (runNow) run();

    return () => {
      stopped = true;
      names.forEach((name) => socket.off(name, run));
      socket.off('connect', onConnect);
      clearInterval(fallback);
    };
  }, [eventKey, runNow]);
}
