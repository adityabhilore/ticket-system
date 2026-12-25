/**
 * Reset one user's password. The password is typed at a hidden prompt,
 * so it is never stored in code or shell history.
 *
 * Usage (from backend/): node scripts/reset-password.js user@example.com
 */
const readline = require('readline');
const { hashPassword } = require('../utils/auth');
const { query, queryOne, closeConnection } = require('../config/database');

const askHidden = (prompt) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    rl.question(prompt, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    // Suppress echo of typed characters (prompt is already printed)
    rl._writeToOutput = () => {};
  });

async function main() {
  const email = process.argv[2];
  if (!email) throw new Error('Usage: node scripts/reset-password.js <email>');
  if (!process.stdin.isTTY) throw new Error('Run this in an interactive terminal.');

  const user = await queryOne(
    'SELECT UserID, Name, Email, Role, IsDeleted FROM Users WHERE Email = ?',
    [email]
  );
  if (!user) throw new Error(`No user found with email ${email}`);

  console.log(`Account: ${user.Name} <${user.Email}>, role ${user.Role}, UserID ${user.UserID}`);
  if (Number(user.IsDeleted)) console.log('Warning: this account is marked as deleted.');

  const password = await askHidden('New password (min 8 characters, hidden): ');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');
  const confirm = await askHidden('Repeat new password: ');
  if (password !== confirm) throw new Error('Passwords do not match.');

  const hash = await hashPassword(password);
  const result = await query('UPDATE Users SET PasswordHash = ? WHERE UserID = ?', [
    hash,
    user.UserID,
  ]);
  if (result.recordset.affectedRows !== 1) throw new Error('No row was updated.');

  console.log(`Password updated for ${user.Email}.`);
}

main()
  .catch((err) => {
    console.error('Error:', err.message);
    process.exitCode = 1;
  })
  .finally(closeConnection);
