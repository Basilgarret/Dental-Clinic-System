const FILTERS = {
  dentists: {
    search: ['name', 'specialty'],
  },
  patients: {
    search: ['name', 'email', 'phone'],
    dateColumn: 'registered',
  },
  appointments: {
    search: ['type', 'notes'],
    dateColumn: 'date',
    filters: { patientId: 'patient_id', dentistId: 'dentist_id', status: 'status', type: 'type' },
  },
  dental_records: {
    search: ['procedure_name', 'diagnosis', 'notes'],
    dateColumn: 'date',
    filters: { patientId: 'patient_id', dentistId: 'dentist_id' },
  },
  prescriptions: {
    search: ['notes'],
    dateColumn: 'date',
    filters: { patientId: 'patient_id', dentistId: 'dentist_id', status: 'status' },
  },
  transactions: {
    search: ['description', 'method', 'status'],
    dateColumn: 'date',
    filters: { patientId: 'patient_id', dentistId: 'dentist_id', status: 'status' },
  },
  follow_ups: {
    search: ['reason', 'notes'],
    dateColumn: 'scheduled_date',
    filters: { patientId: 'patient_id', dentistId: 'dentist_id', status: 'status' },
  },
  services: {
    search: ['name', 'description'],
  },
};

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function queryValue(query, key) {
  const value = query[key];
  if (Array.isArray(value) || (value !== undefined && typeof value !== 'string')) {
    throw badRequest(`${key} must be provided once as a string.`);
  }
  return value;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function buildListQuery(table, query, scope = { sql: '', params: [] }, alias = '') {
  const definition = FILTERS[table];
  if (!definition) throw new Error(`List filters are not configured for ${table}.`);
  const input = query || {};
  const supported = new Set(['page', 'pageSize', 'search', 'dateFrom', 'dateTo', ...Object.keys(definition.filters || {})]);
  for (const key of Object.keys(input)) {
    if (!supported.has(key)) throw badRequest(`Filtering by ${key} is not supported for this resource.`);
  }

  const conditions = [];
  const params = [...(scope.params || [])];
  const column = (name) => alias ? `${alias}.${name}` : name;
  if (scope.sql) conditions.push(`(${scope.sql})`);

  for (const key of Object.keys(definition.filters || {})) {
    const value = queryValue(input, key);
    if (value !== undefined && value !== '') {
      params.push(value);
      conditions.push(`${column(definition.filters[key])} = $${params.length}`);
    }
  }

  const search = queryValue(input, 'search');
  if (search !== undefined) {
    const term = search.trim();
    if (term.length > 200) throw badRequest('search must be 200 characters or fewer.');
    if (term) {
      params.push(`%${term}%`);
      const parameter = `$${params.length}`;
      conditions.push(`(${definition.search.map((field) => `${column(field)} ILIKE ${parameter}`).join(' OR ')})`);
    }
  }

  if (definition.dateColumn) {
    const dateColumn = column(definition.dateColumn);
    for (const [key, operator] of [['dateFrom', '>='], ['dateTo', '<=']]) {
      const value = queryValue(input, key);
      if (value !== undefined) {
        if (!validDate(value)) throw badRequest(`${key} must be a valid date in YYYY-MM-DD format.`);
        params.push(value);
        conditions.push(`${dateColumn} ${operator} $${params.length}::date`);
      }
    }
  } else if (input.dateFrom !== undefined || input.dateTo !== undefined) {
    throw badRequest(`Date filters are not supported for ${table}.`);
  }

  const rawPage = queryValue(input, 'page');
  const rawPageSize = queryValue(input, 'pageSize');
  const parsePositiveInteger = (value, key, fallback) => {
    if (value === undefined) return fallback;
    if (!/^[1-9]\d*$/.test(value)) throw badRequest(`${key} must be a positive integer.`);
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed)) throw badRequest(`${key} must be a safe integer.`);
    return parsed;
  };
  const page = parsePositiveInteger(rawPage, 'page', 1);
  const pageSize = parsePositiveInteger(rawPageSize, 'pageSize', 25);
  if (pageSize > 100) throw badRequest('pageSize must be 100 or fewer.');

  const filtered = Object.keys(input).some((key) => !['page', 'pageSize'].includes(key));
  const paginated = filtered || rawPage !== undefined || rawPageSize !== undefined;
  return {
    where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
    paginated,
    page,
    pageSize,
    offset: (page - 1) * pageSize,
  };
}

module.exports = { buildListQuery };
