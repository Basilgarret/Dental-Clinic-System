const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const rootEnvPath = path.resolve(__dirname, '..', '.env');
const envPath = fs.existsSync(rootEnvPath) ? rootEnvPath : path.join(__dirname, '.env');
dotenv.config({ path: envPath });

const { Pool } = require('pg');
const poolMax = Number(process.env.PGPOOL_MAX || 20);
if (!Number.isSafeInteger(poolMax) || poolMax < 1 || poolMax > 50) {
  throw new Error('PGPOOL_MAX must be an integer between 1 and 50.');
}

const pool = new Pool({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT) || 5432,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  max: poolMax,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL idle-client error:', error);
});

module.exports = { pool };
