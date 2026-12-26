import { io } from 'socket.io-client';
import { API_URL } from './api';

/**
 * Live connection to the backend. It only says that something changed;
 * the data itself is loaded through the API. Events: see
 * backend/services/realtime.js
 */
const socket = io(new URL(API_URL, window.location.href).origin, {
  autoConnect: false,
  auth: (send) => send({ token: localStorage.getItem('token') }),
});

export const connectRealtime = () => socket.connect();
export const disconnectRealtime = () => socket.disconnect();

export default socket;
