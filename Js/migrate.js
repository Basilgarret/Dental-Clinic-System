// Applies schema.sql to the database configured in .env.
// Run with: npm run migrate
const fs = require('fs');
const path = require('path');

async function migrate() {
  const { pool } = require('./database');
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  console.log('Connecting to the configured PostgreSQL database...');
  try {
    const client = await pool.connect();
    try {
      console.log('Running schema.sql ...');
      await client.query(sql);
      console.log('Done. Tables created: dentists, users, patients, appointments, dental_records, prescriptions, transactions, services.');
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exitCode = 1;
});
