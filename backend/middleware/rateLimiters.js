const { rateLimit } = require('express-rate-limit');

const WINDOW_MS = 15 * 60 * 1000;

const createLimiter = (options) =>
  rateLimit({
    windowMs: WINDOW_MS,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many attempts. Please wait 15 minutes and try again.',
    },
    ...options,
  });

// Counts are kept in memory: they reset on restart and are per server instance.
const forgotPasswordIpLimiter = createLimiter({ limit: 10 });

// Protects one inbox from being flooded, even from many IPs. Must run after
// email validation. Applies to unknown emails too, so it reveals nothing.
const forgotPasswordEmailLimiter = createLimiter({
  limit: 3,
  keyGenerator: (req) => req.body.email.toLowerCase(),
});

const resetPasswordLimiter = createLimiter({ limit: 10 });

module.exports = {
  forgotPasswordIpLimiter,
  forgotPasswordEmailLimiter,
  resetPasswordLimiter,
};
