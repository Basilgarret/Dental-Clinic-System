const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const rootEnvPath = path.resolve(__dirname, '..', '.env');
const envPath = fs.existsSync(rootEnvPath) ? rootEnvPath : path.join(__dirname, '.env');
dotenv.config({ path: envPath });

const { Pool } = require('pg');
const { getPoolConfig } = require('./database-config');
const pool = new Pool(getPoolConfig(process.env));

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL idle-client error:', error);
});

module.exports = { pool };
