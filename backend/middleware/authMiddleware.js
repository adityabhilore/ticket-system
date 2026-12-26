const { getSessionUser } = require('../services/sessionService');

/**
 * JWT token verification middleware
 */
const verifyToken = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];

  if (!token) {
    return res.status(401).json({ message: 'No token provided' });
  }

  try {
    const session = await getSessionUser(token);
    if (!session) {
      return res.status(401).json({ message: 'Invalid or expired token' });
    }
    req.userId = session.userId;
    req.companyId = session.companyId;
    req.role = session.role;
  } catch (err) {
    // Not a 401: that would log people out when only the database is unavailable
    console.error('Token check error:', err.message);
    return res.status(500).json({ message: 'Server error' });
  }
  return next();
};

/**
 * Role-based authorization middleware
 */
const authorize = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.role || !allowedRoles.includes(req.role)) {
      return res.status(403).json({ 
        message: 'Access denied. Insufficient permissions.' 
      });
    }
    next();
  };
};

const USER_ROLES = ['Admin', 'Manager', 'Engineer', 'Client'];

/**
 * Checks the role requested for a new user: it must be a known role, and only
 * an Admin may create another Admin. Run after verifyToken.
 */
const checkNewUserRole = (req, res, next) => {
  const { role } = req.body;

  // Missing roles are left to the route (default or "required" error).
  if (role === undefined || role === null || role === '') return next();

  if (!USER_ROLES.includes(role)) {
    return res.status(400).json({ success: false, message: 'Invalid role' });
  }
  if (role === 'Admin' && req.role !== 'Admin') {
    return res.status(403).json({
      success: false,
      message: 'Only an Admin can create another Admin',
    });
  }
  next();
};

/**
 * Company data isolation middleware
 */
const companyFilter = (req, res, next) => {
  // Add companyId to request for use in data queries
  req.companyFilter = { companyId: req.companyId };
  next();
};

module.exports = {
  verifyToken,
  authorize,
  checkNewUserRole,
  companyFilter,
};
