const { verifyUserPassword, createUser, getUserById } = require('../services/userService');
const { generateToken, hashPassword } = require('../utils/auth');
const { body } = require('express-validator');
const crypto = require('crypto');
const { query, queryOne } = require('../config/database');
const { sendEmail } = require('../services/emailService');

const RESET_TOKEN_TTL_MINUTES = 60;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

// A generic response so we never reveal whether an email is registered.
const GENERIC_FORGOT_MESSAGE =
  'If an account exists for that email, a password reset link has been sent.';

// Keep dots and +tags: name+tag@gmail.com can be a separate account here.
const EMAIL_NORMALIZE_OPTIONS = {
  gmail_remove_dots: false,
  gmail_remove_subaddress: false,
  gmail_convert_googlemaildotcom: false,
  outlookdotcom_remove_subaddress: false,
  yahoo_remove_subaddress: false,
  icloud_remove_subaddress: false,
};

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

/**
 * Login controller
 */
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    console.log('🔐 LOGIN ATTEMPT:', email);

    if (!email || !password) {
      console.log('❌ Missing email or password');
      return res.status(400).json({
        success: false,
        message: 'Email and password are required',
      });
    }

    console.log('⏳ Verifying password for:', email);
    const user = await verifyUserPassword(email, password);

    if (!user) {
      console.log('❌ Login failed - Invalid email or password');
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    console.log('✅ User found:', user.Name, '- Role:', user.Role);

    if (user.CompanyStatus !== 'Active') {
      return res.status(403).json({
        success: false,
        message: 'Company is inactive',
      });
    }

    const token = generateToken(user.UserID, user.CompanyID, user.Role);

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        token,
        user: {
          userId: user.UserID,
          name: user.Name,
          email: user.Email,
          companyId: user.CompanyID,
          companyName: user.CompanyName || null,
          role: user.Role,
        },
      },
    });
  } catch (err) {
    console.error('Login error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Login failed',
    });
  }
};

/**
 * Register controller (only for manager/admin)
 */
const register = async (req, res) => {
  try {
    const { name, email, password, companyId, role } = req.body;

    if (!name || !email || !password || !companyId) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required',
      });
    }

    const success = await createUser(name, email, password, companyId, role || 'Client');

    if (!success) {
      return res.status(400).json({
        success: false,
        message: 'Failed to create user',
      });
    }

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
    });
  } catch (err) {
    console.error('Register error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Registration failed',
    });
  }
};

/**
 * Get current user info
 */
const getCurrentUser = async (req, res) => {
  try {
    const userId = req.userId;

    const user = await getUserById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (err) {
    console.error('Get current user error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to get user information',
    });
  }
};

/**
 * Forgot password: generate a reset token and email a reset link.
 * Always responds generically so account existence is not revealed.
 */
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    const user = await queryOne(
      'SELECT UserID, Name, Email FROM Users WHERE Email = ? AND IsDeleted = 0',
      [email]
    );

    // Only generate a token if the user exists, but always reply the same way.
    if (user) {
      // Invalidate any earlier unused tokens for this user.
      await query('UPDATE PasswordResets SET Used = 1 WHERE UserID = ? AND Used = 0', [
        user.UserID,
      ]);

      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);

      await query(
        'INSERT INTO PasswordResets (UserID, TokenHash, ExpiresAt) VALUES (?, ?, ?)',
        [user.UserID, tokenHash, expiresAt]
      );

      const resetUrl = `${FRONTEND_URL}/reset-password?token=${rawToken}`;

      // In development, log the link so it can be tested without working SMTP.
      if (process.env.NODE_ENV !== 'production') {
        console.log(`🔑 Password reset link for ${user.Email}: ${resetUrl}`);
      }

      const html = `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto">
          <h2>Reset your password</h2>
          <p>Hi ${user.Name || 'there'},</p>
          <p>We received a request to reset your TicketDesk password. Click the button below to choose a new one. This link expires in ${RESET_TOKEN_TTL_MINUTES} minutes.</p>
          <p style="margin:24px 0">
            <a href="${resetUrl}" style="background:#2563EB;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">Reset Password</a>
          </p>
          <p>If the button doesn't work, paste this link into your browser:</p>
          <p style="word-break:break-all;color:#2563EB">${resetUrl}</p>
          <p style="color:#64748B;font-size:13px">If you didn't request this, you can safely ignore this email.</p>
        </div>`;

      // Not awaited: waiting for SMTP would make replies slower for real accounts
      // and so reveal which emails are registered.
      sendEmail(
        user.Email,
        'Reset your TicketDesk password',
        html,
        'password_reset',
        null,
        user.Name
      ).catch((mailErr) => {
        console.error('Password reset email failed to send:', mailErr.message);
      });
    }

    return res.status(200).json({ success: true, message: GENERIC_FORGOT_MESSAGE });
  } catch (err) {
    console.error('Forgot password error:', err.message);
    return res.status(500).json({ success: false, message: 'Could not process request' });
  }
};

/**
 * Reset password: verify the token and set a new password.
 */
const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;

    const tokenHash = hashToken(token);
    const record = await queryOne(
      'SELECT ResetID, UserID, ExpiresAt, Used FROM PasswordResets WHERE TokenHash = ?',
      [tokenHash]
    );

    if (!record || record.Used || new Date(record.ExpiresAt) < new Date()) {
      return res.status(400).json({
        success: false,
        message: 'This reset link is invalid or has expired. Please request a new one.',
      });
    }

    const newHash = await hashPassword(password);
    await query('UPDATE Users SET PasswordHash = ? WHERE UserID = ?', [newHash, record.UserID]);
    await query('UPDATE PasswordResets SET Used = 1 WHERE ResetID = ?', [record.ResetID]);

    return res.status(200).json({
      success: true,
      message: 'Your password has been reset. You can now sign in.',
    });
  } catch (err) {
    console.error('Reset password error:', err.message);
    return res.status(500).json({ success: false, message: 'Could not reset password' });
  }
};

/**
 * Validation rules for forgot password
 */
const forgotPasswordValidationRules = () => {
  return [body('email').isEmail().normalizeEmail(EMAIL_NORMALIZE_OPTIONS)];
};

/**
 * Validation rules for reset password
 */
const resetPasswordValidationRules = () => {
  return [
    body('token').isString().notEmpty(),
    body('password').isLength({ min: 6 }),
  ];
};

/**
 * Validation rules for login
 */
const loginValidationRules = () => {
  return [
    body('email').isEmail().normalizeEmail(EMAIL_NORMALIZE_OPTIONS),
    body('password').exists().trim(),
  ];
};

/**
 * Validation rules for register
 */
const registerValidationRules = () => {
  return [
    body('name').notEmpty().trim(),
    body('email').isEmail().normalizeEmail(EMAIL_NORMALIZE_OPTIONS),
    body('password').isLength({ min: 6 }),
    body('companyId').isNumeric(),
  ];
};

module.exports = {
  login,
  register,
  getCurrentUser,
  forgotPassword,
  resetPassword,
  loginValidationRules,
  registerValidationRules,
  forgotPasswordValidationRules,
  resetPasswordValidationRules,
};
