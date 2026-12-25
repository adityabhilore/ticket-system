const bcrypt = require('bcryptjs');

// Generate a hash for each password given on the command line
async function generateHashes() {
  const passwords = process.argv.slice(2);
  if (passwords.length === 0) {
    console.error('Usage: node generateBothHashes.js <password> [<password> ...]');
    process.exit(1);
  }

  for (const [i, password] of passwords.entries()) {
    console.log(`Hash ${i + 1}:`, await bcrypt.hash(password, 10));
  }
}

generateHashes();
