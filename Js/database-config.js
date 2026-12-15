function getPoolConfig(env) {
  const poolMax = Number(env.PGPOOL_MAX || 20);
  if (!Number.isSafeInteger(poolMax) || poolMax < 1 || poolMax > 50) {
    throw new Error('PGPOOL_MAX must be an integer between 1 and 50.');
  }

  const connectionConfig = env.DATABASE_URL
    ? { connectionString: env.DATABASE_URL }
    : {
      host: env.PGHOST,
      port: env.PGPORT ? Number(env.PGPORT) : 5432,
      database: env.PGDATABASE,
      user: env.PGUSER,
      password: env.PGPASSWORD,
    };

  if (!env.DATABASE_URL) {
    const missing = ['PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD']
      .filter((name) => !env[name]);
    if (missing.length) {
      throw new Error(`Missing PostgreSQL settings: ${missing.join(', ')}. Set DATABASE_URL or all PG* settings.`);
    }
    if (!Number.isInteger(connectionConfig.port) || connectionConfig.port < 1 || connectionConfig.port > 65535) {
      throw new Error('PGPORT must be an integer between 1 and 65535.');
    }
  }

  return {
    ...connectionConfig,
    max: poolMax,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  };
}

module.exports = { getPoolConfig };
