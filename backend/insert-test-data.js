const path = require('path');
const { query } = require('./config/database');

async function insertTestData() {
  try {
    console.log('🔄 Inserting test data...\n');

    // 1. Insert Companies
    console.log('📦 Inserting Companies...');
    await query(
      `INSERT IGNORE INTO Companies (CompanyID, Name, ContactEmail, Phone, Status) 
       VALUES (?, ?, ?, ?, ?)`,
      [1, 'TechCorp Solutions', 'contact@techcorp.com', '555-0001', 'Active']
    );

    // 2. Insert Users with password hash for 'password123'
    // Hash: $2a$10$vP.x1FJsmnr.cTzVePXwNuGQPbEOazqXdBBq8WJuOHc8VQqyxGR.2
    console.log('👤 Inserting Users...');
    const users = [
      ['Admin User', 'admin@company.com', '$2a$10$vP.x1FJsmnr.cTzVePXwNuGQPbEOazqXdBBq8WJuOHc8VQqyxGR.2', 1, 'Admin'],
      ['Client User', 'client@company.com', '$2a$10$vP.x1FJsmnr.cTzVePXwNuGQPbEOazqXdBBq8WJuOHc8VQqyxGR.2', 1, 'Client'],
      ['Manager User', 'manager@company.com', '$2a$10$vP.x1FJsmnr.cTzVePXwNuGQPbEOazqXdBBq8WJuOHc8VQqyxGR.2', 1, 'Manager'],
      ['Engineer User', 'engineer@company.com', '$2a$10$vP.x1FJsmnr.cTzVePXwNuGQPbEOazqXdBBq8WJuOHc8VQqyxGR.2', 1, 'Engineer'],
    ];

    for (const user of users) {
      await query(
        `INSERT IGNORE INTO Users (Name, Email, PasswordHash, CompanyID, Role, CreatedAt) 
         VALUES (?, ?, ?, ?, ?, NOW())`,
        user
      );
      console.log(`  ✅ Inserted: ${user[1]} (${user[4]})`);
    }

    // 3. Insert Status
    console.log('📊 Inserting Status...');
    const statuses = [
      ['Open', 'Ticket is newly created'],
      ['In Progress', 'Ticket is being worked on'],
      ['Resolved', 'Ticket has been resolved'],
      ['Closed', 'Ticket has been closed'],
      ['On Hold', 'Ticket is on hold'],
    ];

    for (const status of statuses) {
      await query(
        `INSERT IGNORE INTO Status (Name, Description) VALUES (?, ?)`,
        status
      );
    }

    // 4. Insert Priority
    console.log('🎯 Inserting Priority...');
    const priorities = [
      ['Critical', 4],
      ['High', 8],
      ['Medium', 24],
      ['Low', 48],
    ];

    for (const priority of priorities) {
      await query(
        `INSERT IGNORE INTO Priority (Name, SLAHours) VALUES (?, ?)`,
        priority
      );
    }

    console.log('\n✅ Test data inserted successfully!\n');
    console.log('📝 You can now login with:');
    console.log('  Email: admin@company.com');
    console.log('  Password: password123\n');
    console.log('  OR any of these users:');
    console.log('  - client@company.com (password123)');
    console.log('  - manager@company.com (password123)');
    console.log('  - engineer@company.com (password123)\n');

    process.exit(0);
  } catch (err) {
    console.error('❌ Error inserting test data:', err.message);
    console.error(err);
    process.exit(1);
  }
}

insertTestData();
