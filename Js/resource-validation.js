const RESOURCE_RULES = {
  dentists: {
    required: ['name', 'specialty'],
    strings: ['name', 'specialty', 'phone', 'email'],
    booleans: ['active'],
  },
  patients: {
    required: ['name', 'dob', 'gender', 'phone', 'email'],
    strings: ['name', 'gender', 'phone', 'email', 'address', 'allergies', 'dentistId'],
    dates: ['dob'],
  },
  appointments: {
    required: ['patientId', 'dentistId', 'date', 'time', 'type', 'status'],
    strings: ['patientId', 'dentistId', 'time', 'type', 'status', 'notes', 'clinicId', 'serviceId'],
    dates: ['date', 'rescheduleDate'],
    enums: { status: ['Requested', 'Scheduled', 'Reschedule Requested', 'Completed', 'Cancelled', 'Rejected'] },
  },
  dental_records: {
    required: ['patientId', 'dentistId', 'date', 'procedure'],
    strings: ['patientId', 'dentistId', 'tooth', 'procedure', 'diagnosis', 'notes'],
    dates: ['date'],
  },
  prescriptions: {
    required: ['patientId', 'dentistId', 'date', 'status'],
    strings: ['patientId', 'dentistId', 'status', 'notes'],
    dates: ['date'],
    arrays: ['meds'],
    enums: { status: ['Active', 'Completed'] },
  },
  transactions: {
    required: ['patientId', 'date', 'description', 'amount', 'method', 'status'],
    strings: ['patientId', 'description', 'method', 'status'],
    dates: ['date'],
    numbers: { amount: { min: 0 } },
    enums: { method: ['Cash', 'Card', 'Insurance', 'Online'], status: ['Paid', 'Pending', 'Overdue'] },
  },
  services: {
    required: ['name', 'price'],
    strings: ['name', 'description'],
    numbers: { price: { min: 0 }, durationMinutes: { min: 1, integer: true } },
    booleans: ['active'],
  },
};

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateResourcePayload(table, payload, partial = false) {
  const rules = RESOURCE_RULES[table];
  if (!rules) return `Validation is not configured for ${table}.`;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return 'The request body must be an object.';

  if (!partial) {
    const missing = rules.required.find((key) => payload[key] === undefined || payload[key] === null || payload[key] === '');
    if (missing) return `${missing} is required.`;
  }

  for (const key of rules.strings || []) {
    if (payload[key] !== undefined && payload[key] !== null && typeof payload[key] !== 'string') {
      return `${key} must be a string.`;
    }
  }
  for (const key of rules.dates || []) {
    if (payload[key] !== undefined && payload[key] !== null && payload[key] !== '' && !validDate(payload[key])) {
      return `${key} must be a valid date in YYYY-MM-DD format.`;
    }
  }
  for (const [key, constraints] of Object.entries(rules.numbers || {})) {
    if (payload[key] === undefined || payload[key] === null) continue;
    const value = Number(payload[key]);
    if (!Number.isFinite(value) || value < constraints.min || (constraints.integer && !Number.isInteger(value))) {
      const type = constraints.integer ? 'an integer' : 'a number';
      return `${key} must be ${type} greater than or equal to ${constraints.min}.`;
    }
  }
  for (const [key, allowed] of Object.entries(rules.enums || {})) {
    if (payload[key] !== undefined && !allowed.includes(payload[key])) {
      return `${key} must be one of: ${allowed.join(', ')}.`;
    }
  }
  for (const key of rules.booleans || []) {
    if (payload[key] !== undefined && typeof payload[key] !== 'boolean') return `${key} must be a boolean.`;
  }
  for (const key of rules.arrays || []) {
    if (payload[key] !== undefined && !Array.isArray(payload[key])) return `${key} must be an array.`;
  }
  return null;
}

module.exports = { validateResourcePayload };
