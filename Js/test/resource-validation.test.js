const test = require('node:test');
const assert = require('node:assert/strict');
const { validateResourcePayload } = require('../resource-validation');

test('appointment status values match the database constraint', () => {
  const appointment = {
    patientId: 'P1',
    dentistId: 'D1',
    date: '2026-11-23',
    time: '09:00',
    type: 'Checkup',
    status: 'Invalid',
  };

  assert.match(validateResourcePayload('appointments', appointment), /status must be one of:/);
  assert.equal(validateResourcePayload('appointments', { ...appointment, status: 'Scheduled' }), null);
});

test('transaction methods and statuses match the database constraints', () => {
  const transaction = {
    patientId: 'P1',
    date: '2026-11-23',
    description: 'Checkup',
    amount: 25,
    method: 'Wire',
    status: 'Paid',
  };

  assert.match(validateResourcePayload('transactions', transaction), /method must be one of:/);
  assert.equal(
    validateResourcePayload('transactions', { ...transaction, method: 'Cash' }),
    null
  );
});

test('service duration must be an integer', () => {
  const service = { name: 'Cleaning', price: 25, durationMinutes: 30.5 };

  assert.match(validateResourcePayload('services', service), /durationMinutes must be an integer/);
  assert.equal(validateResourcePayload('services', { ...service, durationMinutes: 30 }), null);
});
