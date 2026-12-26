/** Read `?days=30`. Gives null without it (all time) and undefined when it is not a number from 1 to 9999. */
const parseDays = (value) => {
  if (value === undefined) return null;
  return /^\d{1,4}$/.test(value) && Number(value) > 0 ? Number(value) : undefined;
};

module.exports = { parseDays };
