/**
 * Websites whose pages may use the API: FRONTEND_URL, plus any others listed in
 * CORS_ORIGIN (separated by commas). Outside production, every localhost address
 * is allowed too. Requests without an Origin header do not come from another
 * website's page, so they are not checked here.
 */
const LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const toOrigin = (address) => {
  try {
    const { origin } = new URL(address);
    if (origin !== 'null') return origin;
  } catch (err) {
    // Reported below
  }
  throw new Error(`"${address}" in FRONTEND_URL or CORS_ORIGIN is not a full address, such as https://example.com`);
};

const getAllowedOrigins = ({ FRONTEND_URL, CORS_ORIGIN = '', NODE_ENV } = process.env) => {
  const addresses = [FRONTEND_URL || 'http://localhost:3000', ...CORS_ORIGIN.split(',')]
    .map((address) => address.trim())
    .filter(Boolean);
  const origins = [...new Set(addresses.map(toOrigin))];
  return NODE_ENV === 'production' ? origins : [...origins, LOCALHOST];
};

const isAllowedOrigin = (origin, allowed = getAllowedOrigins()) =>
  !origin || allowed.some((entry) => (entry instanceof RegExp ? entry.test(origin) : entry === origin));

module.exports = { getAllowedOrigins, isAllowedOrigin };
