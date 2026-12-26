const readline = require('readline');

const openPrompt = () =>
  readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });

const ask = (prompt) =>
  new Promise((resolve) => {
    const rl = openPrompt();
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });

/** Ask without showing what is typed. */
const askHidden = (prompt) =>
  new Promise((resolve) => {
    const rl = openPrompt();
    rl.question(prompt, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    // Suppress echo of typed characters (prompt is already printed)
    rl._writeToOutput = () => {};
  });

/** Ask for a new password twice. */
const askNewPassword = async () => {
  const password = await askHidden('New password (min 8 characters, hidden): ');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');
  const confirm = await askHidden('Repeat new password: ');
  if (password !== confirm) throw new Error('Passwords do not match.');
  return password;
};

module.exports = { ask, askNewPassword };
