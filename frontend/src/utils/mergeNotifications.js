/** Join two lists, keeping the first copy of a notification found in both. */
export const mergeNotifications = (first, second) => {
  const seen = new Set(first.map((item) => item.NotificationID));
  return [...first, ...second.filter((item) => !seen.has(item.NotificationID))];
};
