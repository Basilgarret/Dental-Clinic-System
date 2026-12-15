const test = require('node:test');
const assert = require('node:assert/strict');
const { getPoolConfig } = require('../database-config');

test('hosted PostgreSQL URLs are used without exposing URL parts in separate settings', () => {
  const connectionString = 'postgresql://user:password@db.example.test/clinic?sslmode=require';
  const config = getPoolConfig({ DATABASE_URL: connectionString, PGPOOL_MAX: '4' });

  assert.equal(config.connectionString, connectionString);
  assert.equal(config.max, 4);
  assert.equal(config.connectionTimeoutMillis, 5000);
  assert.equal(config.host, undefined);
});

test('local PostgreSQL settings remain supported', () => {
  const config = getPoolConfig({
    PGHOST: 'localhost',
    PGPORT: '5432',
    PGDATABASE: 'clinic_test',
    PGUSER: 'postgres',
    PGPASSWORD: 'local-test-password',
  });

  assert.equal(config.host, 'localhost');
  assert.equal(config.port, 5432);
  assert.equal(config.database, 'clinic_test');
});

test('database configuration reports missing local settings', () => {
  assert.throws(
    () => getPoolConfig({ PGHOST: 'localhost' }),
    /Missing PostgreSQL settings: PGDATABASE, PGUSER, PGPASSWORD/
  );
});

test('database configuration rejects invalid pool sizes and ports', () => {
  assert.throws(
    () => getPoolConfig({ DATABASE_URL: 'postgresql://db.example.test/clinic', PGPOOL_MAX: '0' }),
    /PGPOOL_MAX must be an integer between 1 and 50/
  );
  assert.throws(
    () => getPoolConfig({
      PGHOST: 'localhost',
      PGPORT: '70000',
      PGDATABASE: 'clinic_test',
      PGUSER: 'postgres',
      PGPASSWORD: 'password',
    }),
    /PGPORT must be an integer between 1 and 65535/
  );
});
