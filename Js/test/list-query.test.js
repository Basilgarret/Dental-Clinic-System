const test = require('node:test');
const assert = require('node:assert/strict');
const { buildListQuery } = require('../list-query');

test('appointment list queries combine filters with bounded pagination', () => {
  const query = buildListQuery('appointments', {
    status: 'Scheduled',
    type: 'Checkup',
    page: '2',
    pageSize: '25',
  });

  assert.equal(query.paginated, true);
  assert.equal(query.page, 2);
  assert.equal(query.pageSize, 25);
  assert.equal(query.offset, 25);
  assert.deepEqual(query.params, ['Scheduled', 'Checkup']);
  assert.match(query.where, /status = \$1/);
  assert.match(query.where, /type = \$2/);
});

test('list pagination rejects requests above the configured page-size limit', () => {
  assert.throws(
    () => buildListQuery('appointments', { page: '1', pageSize: '101' }),
    /pageSize must be 100 or fewer/
  );
});

test('follow-up lists support scoped date and status filters with pagination', () => {
  const query = buildListQuery('follow_ups', {
    status: 'Scheduled',
    dateFrom: '2026-01-01',
    page: '1',
    pageSize: '25',
  }, { sql: 'f.patient_id = $1', params: ['P1'] }, 'f');

  assert.equal(query.paginated, true);
  assert.deepEqual(query.params, ['P1', 'Scheduled', '2026-01-01']);
  assert.match(query.where, /f\.patient_id = \$1/);
  assert.match(query.where, /f\.status = \$2/);
  assert.match(query.where, /f\.scheduled_date >= \$3::date/);
});
