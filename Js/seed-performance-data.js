const { pool } = require('./database');

const targets = new Set([1000, 10000, 50000, 100000, 200000]);
const historyTables = [
  {
    name: 'appointments',
    countSql: 'SELECT count(*)::int AS count FROM appointments WHERE patient_id = $1 AND left(notes, length($2)) = $2',
    insertSql: `INSERT INTO appointments (patient_id, dentist_id, date, time, type, status, notes)
                SELECT $1, $2, CURRENT_DATE - (n % 3650)::int,
                       to_char(TIMESTAMP '2000-01-01 08:00' + ((n % 20) * INTERVAL '30 minutes'), 'HH24:MI'),
                       'Performance test visit', 'Completed', $3 || 'appointment:' || n::text
                FROM generate_series(1, $4::int) AS n`,
  },
  {
    name: 'dental_records',
    countSql: 'SELECT count(*)::int AS count FROM dental_records WHERE patient_id = $1 AND left(notes, length($2)) = $2',
    insertSql: `INSERT INTO dental_records (patient_id, dentist_id, date, tooth, procedure_name, diagnosis, notes)
                SELECT $1, $2, CURRENT_DATE - (n % 3650)::int, 'T' || (n % 32)::text,
                       'Synthetic test procedure', 'Synthetic test diagnosis',
                       $3 || 'record:' || n::text
                FROM generate_series(1, $4::int) AS n`,
  },
  {
    name: 'prescriptions',
    countSql: 'SELECT count(*)::int AS count FROM prescriptions WHERE patient_id = $1 AND left(notes, length($2)) = $2',
    insertSql: `INSERT INTO prescriptions (patient_id, dentist_id, date, status, notes)
                SELECT $1, $2, CURRENT_DATE - (n % 3650)::int, 'Completed',
                       $3 || 'prescription:' || n::text
                FROM generate_series(1, $4::int) AS n`,
  },
  {
    name: 'transactions',
    countSql: 'SELECT count(*)::int AS count FROM transactions WHERE patient_id = $1 AND left(description, length($2)) = $2',
    insertSql: `INSERT INTO transactions (patient_id, date, description, amount, method, status)
                SELECT $1, CURRENT_DATE - (n % 3650)::int,
                       $2 || 'transaction:' || n::text, (n % 200000)::numeric / 100,
                       CASE n % 4 WHEN 0 THEN 'Cash' WHEN 1 THEN 'Card'
                                  WHEN 2 THEN 'Insurance' ELSE 'Online' END,
                       CASE n % 3 WHEN 0 THEN 'Paid' WHEN 1 THEN 'Pending' ELSE 'Overdue' END
                FROM generate_series(1, $3::int) AS n`,
  },
];

function readTarget() {
  const index = process.argv.indexOf('--target');
  const target = Number(index >= 0 ? process.argv[index + 1] : NaN);
  if (!targets.has(target)) {
    throw new Error('Use --target with one of: 1000, 10000, 50000, 100000, 200000.');
  }
  return target;
}

async function seedPerformanceData() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Performance data seeding is disabled when NODE_ENV=production.');
  }
  if (process.env.ALLOW_PERFORMANCE_SEED !== 'YES') {
    throw new Error('Set ALLOW_PERFORMANCE_SEED=YES only for a dedicated test database.');
  }
  if (!process.env.K6_USERNAME) {
    throw new Error('Set K6_USERNAME to the Patient test account in the target database.');
  }

  const target = readTarget();
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    const databaseResult = await client.query('SELECT current_database() AS name');
    const databaseName = databaseResult.rows[0].name;
    if (!/(^|[_-])(test|testing|performance)([_-]|$)/i.test(databaseName)) {
      throw new Error(`Refusing to seed database "${databaseName}"; its name must identify it as a test database.`);
    }

    await client.query('BEGIN');
    transactionOpen = true;
    await client.query("SET LOCAL statement_timeout = '5min'");
    const patientResult = await client.query(
      `SELECT p.id, p.dentist_id
       FROM users u JOIN patients p ON p.id = u.id
       WHERE lower(u.username) = lower($1) AND u.role = 'Patient' AND u.disabled_at IS NULL`,
      [process.env.K6_USERNAME]
    );
    if (!patientResult.rowCount) {
      throw new Error('The Patient test account was not found in this test database.');
    }

    const patient = patientResult.rows[0];
    const dentistResult = patient.dentist_id
      ? { rows: [{ id: patient.dentist_id }] }
      : await client.query('SELECT id FROM dentists WHERE active ORDER BY id LIMIT 1');
    if (!dentistResult.rows[0]) {
      throw new Error('Add an active dentist to the test database before seeding patient history.');
    }
    const dentistId = dentistResult.rows[0].id;
    const marker = `PERFTEST:${patient.id}:`;

    await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [marker]);
    const counts = await Promise.all(historyTables.map(async (table) => {
      const result = await client.query(table.countSql, [patient.id, marker]);
      return result.rows[0].count;
    }));
    const currentTotal = counts.reduce((total, count) => total + count, 0);
    if (currentTotal > target) {
      throw new Error(`The test dataset already has ${currentTotal} marked rows; targets cannot decrease because seeding never deletes data.`);
    }

    const additionalRows = target - currentTotal;
    const additionsByTable = historyTables.map((table, index) =>
      Math.floor(additionalRows / historyTables.length)
      + (index < additionalRows % historyTables.length ? 1 : 0));
    for (let index = 0; index < historyTables.length; index += 1) {
      const table = historyTables[index];
      const rows = additionsByTable[index];
      if (!rows) continue;
      const values = table.name === 'transactions'
        ? [patient.id, marker, rows]
        : [patient.id, dentistId, marker, rows];
      await client.query(table.insertSql, values);
    }

    await client.query('COMMIT');
    transactionOpen = false;
    const finalCounts = counts.map((count, index) => count + additionsByTable[index]);
    console.log(`Seeded ${additionalRows} synthetic history rows in "${databaseName}".`);
    console.log(`Total marked history rows: ${target} (${historyTables.map((table, index) => `${table.name}=${finalCounts[index]}`).join(', ')}).`);
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

seedPerformanceData()
  .catch((error) => {
    console.error(`Performance data seeding failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
