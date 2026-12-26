import { useState } from 'react';
import api from '../services/api';
import useLiveData from './useLiveData';

const MESSAGE_EVENTS = ['messages:new', 'messages:read'];
const NOTIFICATION_EVENTS = ['notifications:changed'];

/** Unread chat messages, kept up to date. */
export default function useUnreadCount() {
  const [count, setCount] = useState(0);
  useLiveData(async () => {
    const res = await api.get('/messages/unread-count');
    setCount(res.data.count || 0);
  }, MESSAGE_EVENTS);
  return count;
}

/** Unread notifications, kept up to date. */
export function useUnreadNotifications() {
  const [count, setCount] = useState(0);
  useLiveData(async () => {
    const res = await api.get('/auth/notifications/unread');
    setCount(res.data.unreadCount || 0);
  }, NOTIFICATION_EVENTS);
  return count;
}
