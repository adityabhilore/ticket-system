const { queryOne } = require('../config/database');
const { verifyTokenUtil } = require('../utils/auth');

/**
 * The user a login token belongs to, or null when it must not be used any more.
 * A token stays valid for days, so the account is checked each time: deleted users,
 * inactive companies and a changed role or company all need a new login.
 */
const getSessionUser = async (token) => {
  const session = verifyTokenUtil(token);
  if (!session) return null;

  const user = await queryOne(
    `SELECT u.Role, u.CompanyID
     FROM Users u
     JOIN Companies c ON c.CompanyID = u.CompanyID
     WHERE u.UserID = ? AND IFNULL(u.IsDeleted, 0) = 0
       AND IFNULL(c.IsDeleted, 0) = 0 AND c.Status = 'Active'`,
    [session.userId]
  );
  const isSame = user && user.Role === session.role && user.CompanyID === session.companyId;
  return isSame ? session : null;
};

module.exports = { getSessionUser };
