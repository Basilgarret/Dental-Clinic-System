import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Trend } from 'k6/metrics';

const serverUrl = (__ENV.API_BASE_URL || 'http://localhost:4000').replace(/\/+$/, '');
const profile = __ENV.TEST_PROFILE || 'load';
const logRequestTimings = __ENV.LOG_REQUEST_TIMINGS === 'true';
const patientUsername = __ENV.K6_USERNAME;
const patientPassword = __ENV.K6_PASSWORD;
const adminUsername = __ENV.K6_ADMIN_USERNAME;
const adminPassword = __ENV.K6_ADMIN_PASSWORD;
const clinicId = __ENV.K6_CLINIC_ID;
const dentistId = __ENV.K6_DENTIST_ID;
const matrixVus = Number(__ENV.TEST_VUS || 5);
const today = new Date().toISOString().slice(0, 10);
const runIdDigits = (__ENV.TEST_RUN_ID || String(Date.now())).replace(/\D/g, '');
const runSlotOffset = Number(runIdDigits.slice(-6)) || (Date.now() % (3650 * 1440));
const workflowDuration = new Trend('workflow_duration', true);
const recoveryTime = new Trend('recovery_time', true);

if (!Number.isInteger(matrixVus) || matrixVus < 1 || matrixVus > 200) {
  throw new Error('TEST_VUS must be an integer from 1 to 200 for the matrix profile.');
}

function runWorkflow(name, action) {
  const startedAt = Date.now();
  try {
    group(name, action);
  } finally {
    workflowDuration.add(Date.now() - startedAt, { workflow: name });
  }
}

function reportRequestTiming(label, response, context) {
  if (logRequestTimings) {
    console.log(`[${context}] ${label} status=${response.status} duration=${response.timings.duration.toFixed(2)}ms`);
  }
}

function login(username, password, expectedRole, label) {
  const response = http.post(
    `${serverUrl}/api/auth/login`,
    JSON.stringify({ username, password }),
    {
      headers: { 'Content-Type': 'application/json' },
      tags: { name: 'POST /api/auth/login' },
    }
  );
  reportRequestTiming('POST /api/auth/login', response, label);
  const user = response.status === 200 ? response.json('user') : null;
  const passed = check(response, {
    [`${label} login succeeds as ${expectedRole}`]: (res) => {
      return res.status === 200 && !!user && user.role === expectedRole;
    },
  });
  if (!passed && label.startsWith('setup')) {
    if (response.status !== 200) {
      throw new Error(`${label} failed with HTTP ${response.status}; verify the credentials, account verification, enabled status, and backend database.`);
    }
    const role = user && user.role ? user.role : 'missing';
    throw new Error(`${label} found role "${role}"; the account must have the ${expectedRole} role.`);
  }
  return passed ? user : null;
}

function logout(label) {
  const response = http.post(`${serverUrl}/api/auth/logout`, null, {
    tags: { name: 'POST /api/auth/logout' },
  });
  reportRequestTiming('POST /api/auth/logout', response, label);
  check(response, {
    [`${label} logout succeeds`]: (res) => res.status === 200 && res.json('success') === true,
  });
}

function appointmentSlot(offset) {
  const slot = (runSlotOffset + (__VU * 10000) + __ITER + offset) % (3650 * 1440);
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + Math.floor(slot / 1440) + 1);
  const minute = slot % 1440;
  return {
    date: date.toISOString().slice(0, 10),
    time: `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`,
  };
}

const constantProfiles = {
  load: {
    executor: 'constant-vus',
    vus: 5,
    duration: '1m',
  },
  baseline: {
    executor: 'constant-vus',
    vus: 10,
    duration: '1m',
  },
  matrix: {
    executor: 'constant-vus',
    vus: matrixVus,
    duration: '1m',
  },
};

const profiles = {
  normal: [
    { duration: '30s', target: 1 },
    { duration: '30s', target: 5 },
    { duration: '1m', target: 5 },
    { duration: '30s', target: 0 },
  ],
  'staged-50': [
    { duration: '30s', target: 10 },
    { duration: '1m', target: 10 },
    { duration: '30s', target: 25 },
    { duration: '1m', target: 25 },
    { duration: '30s', target: 40 },
    { duration: '1m', target: 40 },
    { duration: '30s', target: 50 },
    { duration: '1m', target: 50 },
    { duration: '30s', target: 0 },
  ],
  stress: [
    { duration: '30s', target: 25 },
    { duration: '1m', target: 25 },
    { duration: '30s', target: 50 },
    { duration: '1m', target: 50 },
    { duration: '30s', target: 100 },
    { duration: '1m', target: 100 },
    { duration: '30s', target: 150 },
    { duration: '1m', target: 150 },
    { duration: '30s', target: 200 },
    { duration: '1m', target: 200 },
    { duration: '30s', target: 0 },
  ],
};

if (!profiles[profile] && !constantProfiles[profile]) {
  throw new Error(`Unknown TEST_PROFILE "${profile}". Use "normal", "load", "baseline", "matrix", or "stress".`);
}

export const options = {
  ...(constantProfiles[profile]
    ? { scenarios: { [`constant_${constantProfiles[profile].vus}_vus`]: constantProfiles[profile] } }
    : { stages: profiles[profile] }),
  noCookiesReset: true,
  tags: {
    dataset_size: __ENV.DATASET_SIZE || 'unspecified',
    test_run: __ENV.TEST_RUN_ID || 'manual',
  },
  thresholds: {
    http_req_failed: ['staged-50', 'stress'].includes(profile)
      ? [
        'rate<0.01',
        { threshold: 'rate<0.10', abortOnFail: true, delayAbortEval: '30s' },
      ]
      : ['rate<0.01'],
    http_req_duration: ['staged-50', 'stress'].includes(profile)
      ? [
        'avg<=2000',
        'p(95)<=3000',
        { threshold: 'p(95)<60000', abortOnFail: true, delayAbortEval: '30s' },
      ]
      : ['avg<=2000', 'p(95)<=3000'],
    checks: ['rate>0.99'],
  },
};

const dashboardRequests = [
  ['/dentists', 'dentists'],
  ['/patients', 'patients'],
  ['/appointments', 'appointments'],
  ['/records', 'records'],
  ['/prescriptions', 'prescriptions'],
  ['/transactions', 'transactions'],
  ['/services', 'services'],
  ['/clinics', 'clinics'],
  ['/follow-ups', 'follow-ups'],
  ['/notifications', 'notifications'],
];
const paginatedDashboardResources = new Set([
  '/dentists',
  '/patients',
  '/appointments',
  '/records',
  '/prescriptions',
  '/transactions',
  '/services',
  '/follow-ups',
]);

export function setup() {
  if (!patientUsername || !patientPassword) {
    throw new Error('Set K6_USERNAME and K6_PASSWORD to a dedicated Patient test account.');
  }
  if (!adminUsername || !adminPassword) {
    throw new Error('Set K6_ADMIN_USERNAME and K6_ADMIN_PASSWORD to a dedicated Administrator test account.');
  }
  if (!clinicId || !dentistId) {
    throw new Error('Set K6_CLINIC_ID and K6_DENTIST_ID to an approved test clinic and its active dentist.');
  }

  const patient = login(patientUsername, patientPassword, 'Patient', 'setup Patient precheck');
  if (!patient) throw new Error('Patient precheck failed.');

  const administrator = login(adminUsername, adminPassword, 'Administrator', 'setup Administrator precheck');
  if (!administrator) throw new Error('Administrator precheck failed.');

  const clinicResponse = http.get(`${serverUrl}/api/clinics/${encodeURIComponent(clinicId)}`);
  if (clinicResponse.status !== 200) {
    throw new Error(`Clinic precheck failed with HTTP ${clinicResponse.status}; K6_CLINIC_ID must identify an approved clinic in the backend database.`);
  }
  const clinic = clinicResponse.json();
  const activeDentists = Array.isArray(clinic.dentists) ? clinic.dentists : [];
  const hasDentist = activeDentists.some((dentist) => String(dentist.id) === String(dentistId));
  if (!hasDentist) {
    const availableIds = activeDentists.map((dentist) => dentist.id).join(', ') || 'none';
    throw new Error(`Dentist precheck failed; K6_DENTIST_ID must be an active dentist at clinic ${clinicId}. Active dentist IDs there: ${availableIds}.`);
  }
  return { profile };
}

export function teardown(data) {
  if (!data || !['matrix', 'staged-50', 'stress'].includes(data.profile)) return;
  const startedAt = Date.now();
  let recovered = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = http.get(`${serverUrl}/api/health`, {
      timeout: '2s',
      tags: { name: 'GET /api/health (recovery)' },
    });
    let body = null;
    try {
      body = response.json();
    } catch (error) {
      body = null;
    }
    const healthy = response.status === 200 && body && body.status === 'ok' && body.database === 'connected';
    check(response, {
      'API health responds after load': () => healthy,
    });
    if (healthy) {
      recoveryTime.add(Date.now() - startedAt, { result: 'recovered' });
      recovered = true;
      break;
    }
    sleep(1);
  }
  if (!recovered) recoveryTime.add(Date.now() - startedAt, { result: 'timeout' });
}

export default function () {
  runWorkflow('1. Login and logout', () => {
    const user = login(patientUsername, patientPassword, 'Patient', `VU ${__VU} Patient action`);
    if (user) logout(`VU ${__VU} Patient action`);
  });

  const patient = login(patientUsername, patientPassword, 'Patient', `VU ${__VU} Patient workflow setup`);
  if (!patient) {
    sleep(5);
    return;
  }

  runWorkflow('2. View dashboard', () => {
    const responses = http.batch(
      dashboardRequests.map(([path]) => ({
        method: 'GET',
        url: `${serverUrl}/api${path}${paginatedDashboardResources.has(path) ? '?page=1&pageSize=25' : ''}`,
        params: { tags: { name: `GET /api${path}` } },
      }))
    );
    responses.forEach((response, index) => {
      const [path, name] = dashboardRequests[index];
      reportRequestTiming(`GET /api${path} (${name})`, response, `VU ${__VU} iteration ${__ITER}`);
      check(response, {
        [`dashboard ${name} returns a list`]: (res) => {
          if (res.status !== 200) return false;
          const body = res.json();
          return Array.isArray(body) || Boolean(body && Array.isArray(body.items));
        },
      });
    });
  });

  runWorkflow('3. View, search, and paginate lists', () => {
    const response = http.get(
      `${serverUrl}/api/appointments?page=1&pageSize=20&search=${encodeURIComponent('Performance test')}`,
      { tags: { name: 'GET /api/appointments (search,paginate)' } }
    );
    reportRequestTiming('GET /api/appointments (search,paginate)', response, `VU ${__VU} iteration ${__ITER}`);
    check(response, {
      'appointment search returns a paginated result': (res) => {
        if (res.status !== 200) return false;
        const result = res.json();
        return !!result && Array.isArray(result.items) && result.page === 1;
      },
    });
  });

  runWorkflow('4. Create and reschedule appointment', () => {
    const appointmentDate = appointmentSlot(0);
    const nextAppointmentDate = appointmentSlot(1440);
    const response = http.post(
      `${serverUrl}/api/appointments`,
      JSON.stringify({
        patientId: patient.id,
        dentistId,
        clinicId,
        date: appointmentDate.date,
        time: appointmentDate.time,
        type: 'Performance test visit',
        status: 'Requested',
        notes: `K6_PERFTEST:${__VU}:${__ITER}`,
      }),
      { headers: { 'Content-Type': 'application/json' }, tags: { name: 'POST /api/appointments' } }
    );
    reportRequestTiming('POST /api/appointments', response, `VU ${__VU} iteration ${__ITER}`);
    const created = response.status === 201 ? response.json() : null;
    check(response, { 'appointment is created': (res) => !!created && res.status === 201 && !!created.id });
    if (created && created.id) {
      const rescheduleResponse = http.post(
        `${serverUrl}/api/appointments/${encodeURIComponent(created.id)}/reschedule`,
        JSON.stringify({
          date: nextAppointmentDate.date,
          time: nextAppointmentDate.time,
          reason: 'K6 performance test reschedule',
        }),
        { headers: { 'Content-Type': 'application/json' }, tags: { name: 'POST /api/appointments/:id/reschedule' } }
      );
      reportRequestTiming('POST /api/appointments/:id/reschedule', rescheduleResponse, `VU ${__VU} iteration ${__ITER}`);
      check(rescheduleResponse, {
        'appointment is rescheduled': (res) => res.status === 200,
      });
    }
  });

  logout(`VU ${__VU} Patient workflows`);
  const administrator = login(adminUsername, adminPassword, 'Administrator', `VU ${__VU} Administrator workflow setup`);
  if (!administrator) {
    sleep(5);
    return;
  }

  runWorkflow('5. Add and update dental records and prescriptions', () => {
    const recordResponse = http.post(
      `${serverUrl}/api/records`,
      JSON.stringify({
        patientId: patient.id,
        dentistId,
        date: today,
        procedure: 'K6 performance test',
        diagnosis: 'Synthetic test data',
        notes: `K6_PERFTEST:${__VU}:${__ITER}`,
      }),
      { headers: { 'Content-Type': 'application/json' }, tags: { name: 'POST /api/records' } }
    );
    reportRequestTiming('POST /api/records', recordResponse, `VU ${__VU} iteration ${__ITER}`);
    const record = recordResponse.status === 201 ? recordResponse.json() : null;
    check(recordResponse, { 'dental record is created': (res) => !!record && res.status === 201 && !!record.id });
    if (record && record.id) {
      const updateResponse = http.put(
        `${serverUrl}/api/records/${encodeURIComponent(record.id)}`,
        JSON.stringify({ notes: `K6_PERFTEST:${__VU}:${__ITER}:updated` }),
        { headers: { 'Content-Type': 'application/json' }, tags: { name: 'PUT /api/records/:id' } }
      );
      reportRequestTiming('PUT /api/records/:id', updateResponse, `VU ${__VU} iteration ${__ITER}`);
      check(updateResponse, { 'dental record is updated': (res) => res.status === 200 });
    }

    const prescriptionResponse = http.post(
      `${serverUrl}/api/prescriptions`,
      JSON.stringify({
        patientId: patient.id,
        dentistId,
        date: today,
        status: 'Active',
        notes: `K6_PERFTEST:${__VU}:${__ITER}`,
      }),
      { headers: { 'Content-Type': 'application/json' }, tags: { name: 'POST /api/prescriptions' } }
    );
    reportRequestTiming('POST /api/prescriptions', prescriptionResponse, `VU ${__VU} iteration ${__ITER}`);
    const prescription = prescriptionResponse.status === 201 ? prescriptionResponse.json() : null;
    check(prescriptionResponse, {
      'prescription is created': (res) => !!prescription && res.status === 201 && !!prescription.id,
    });
    if (prescription && prescription.id) {
      const updateResponse = http.put(
        `${serverUrl}/api/prescriptions/${encodeURIComponent(prescription.id)}`,
        JSON.stringify({ notes: `K6_PERFTEST:${__VU}:${__ITER}:updated` }),
        { headers: { 'Content-Type': 'application/json' }, tags: { name: 'PUT /api/prescriptions/:id' } }
      );
      reportRequestTiming('PUT /api/prescriptions/:id', updateResponse, `VU ${__VU} iteration ${__ITER}`);
      check(updateResponse, { 'prescription is updated': (res) => res.status === 200 });
    }
  });

  runWorkflow('6. Create transaction and update payment status', () => {
    const response = http.post(
      `${serverUrl}/api/transactions`,
      JSON.stringify({
        patientId: patient.id,
        date: today,
        description: `K6_PERFTEST:${__VU}:${__ITER}`,
        amount: 1,
        method: 'Cash',
        status: 'Pending',
      }),
      { headers: { 'Content-Type': 'application/json' }, tags: { name: 'POST /api/transactions' } }
    );
    reportRequestTiming('POST /api/transactions', response, `VU ${__VU} iteration ${__ITER}`);
    const transaction = response.status === 201 ? response.json() : null;
    check(response, { 'transaction is created': (res) => !!transaction && res.status === 201 && !!transaction.id });
    if (transaction && transaction.id) {
      const statusResponse = http.patch(
        `${serverUrl}/api/transactions/${encodeURIComponent(transaction.id)}/status`,
        JSON.stringify({ status: 'Paid' }),
        { headers: { 'Content-Type': 'application/json' }, tags: { name: 'PATCH /api/transactions/:id/status' } }
      );
      reportRequestTiming('PATCH /api/transactions/:id/status', statusResponse, `VU ${__VU} iteration ${__ITER}`);
      check(statusResponse, { 'transaction payment status is updated': (res) => res.status === 200 });
    }
  });

  logout(`VU ${__VU} Administrator workflows`);
  sleep(5);
}
