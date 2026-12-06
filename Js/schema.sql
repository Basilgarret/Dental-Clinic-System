CREATE SEQUENCE IF NOT EXISTS dentists_id_seq;
CREATE SEQUENCE IF NOT EXISTS patients_id_seq;
CREATE SEQUENCE IF NOT EXISTS appointments_id_seq;
CREATE SEQUENCE IF NOT EXISTS dental_records_id_seq;
CREATE SEQUENCE IF NOT EXISTS prescriptions_id_seq;
CREATE SEQUENCE IF NOT EXISTS transactions_id_seq;
CREATE SEQUENCE IF NOT EXISTS admins_id_seq;
CREATE SEQUENCE IF NOT EXISTS staff_id_seq;
CREATE SEQUENCE IF NOT EXISTS clinic_owners_id_seq;

CREATE TABLE IF NOT EXISTS dentists (
  id TEXT PRIMARY KEY DEFAULT ('D' || nextval('dentists_id_seq')::text),
  name TEXT NOT NULL,
  specialty TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Administrator', 'Dentist', 'Clinic Staff', 'Patient')),
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'users'
      AND column_name = 'email_verified_at'
  ) THEN
    ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMPTZ;
    UPDATE users SET email_verified_at = CURRENT_TIMESTAMP WHERE email <> '';
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (lower(email)) WHERE email <> '';

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS auth_tokens_user_purpose_idx ON auth_tokens (user_id, purpose);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY DEFAULT ('P' || nextval('patients_id_seq')::text),
  name TEXT NOT NULL,
  dob DATE NOT NULL,
  gender TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  allergies TEXT NOT NULL DEFAULT '',
  dentist_id TEXT REFERENCES dentists(id) ON DELETE SET NULL,
  registered DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY DEFAULT ('AP' || nextval('appointments_id_seq')::text),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  dentist_id TEXT NOT NULL REFERENCES dentists(id),
  date DATE NOT NULL,
  time TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Requested', 'Scheduled', 'Completed', 'Cancelled')),
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS dental_records (
  id TEXT PRIMARY KEY DEFAULT ('R' || nextval('dental_records_id_seq')::text),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  dentist_id TEXT NOT NULL REFERENCES dentists(id),
  date DATE NOT NULL,
  tooth TEXT NOT NULL DEFAULT '',
  procedure_name TEXT NOT NULL,
  diagnosis TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS prescriptions (
  id TEXT PRIMARY KEY DEFAULT ('RX' || nextval('prescriptions_id_seq')::text),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  dentist_id TEXT NOT NULL REFERENCES dentists(id),
  date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Active', 'Completed')),
  notes TEXT NOT NULL DEFAULT '',
  meds JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY DEFAULT ('T' || nextval('transactions_id_seq')::text),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  dentist_id TEXT REFERENCES dentists(id) ON DELETE SET NULL,
  date DATE NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  method TEXT NOT NULL CHECK (method IN ('Cash', 'Card', 'Insurance', 'Online')),
  status TEXT NOT NULL CHECK (status IN ('Paid', 'Pending', 'Overdue'))
);

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS dentist_id TEXT;
UPDATE transactions t
SET dentist_id = p.dentist_id
FROM patients p
WHERE p.id = t.patient_id AND t.dentist_id IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'transactions_dentist_id_fkey'
      AND conrelid = 'transactions'::regclass
  ) THEN
    ALTER TABLE transactions
      ADD CONSTRAINT transactions_dentist_id_fkey
      FOREIGN KEY (dentist_id) REFERENCES dentists(id) ON DELETE SET NULL;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS transactions_dentist_id_idx ON transactions(dentist_id);

CREATE OR REPLACE FUNCTION set_transaction_dentist_id()
RETURNS TRIGGER AS $$
BEGIN
  SELECT p.dentist_id INTO NEW.dentist_id
  FROM patients p
  WHERE p.id = NEW.patient_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS transactions_set_dentist_id ON transactions;
CREATE TRIGGER transactions_set_dentist_id
BEFORE INSERT OR UPDATE OF patient_id ON transactions
FOR EACH ROW
EXECUTE FUNCTION set_transaction_dentist_id();

CREATE TABLE IF NOT EXISTS services (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS services_name_lower_idx ON services (lower(name));

ALTER TABLE users ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('Administrator', 'Dentist', 'Clinic Staff', 'Patient', 'Clinic Owner'));

CREATE TABLE IF NOT EXISTS clinics (
  id BIGSERIAL PRIMARY KEY,
  owner_user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  name TEXT NOT NULL,
  registration_number TEXT,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT '',
  latitude NUMERIC(9, 6),
  longitude NUMERIC(9, 6),
  specializations TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'Pending Review'
    CHECK (status IN ('Pending Review', 'Approved', 'Rejected')),
  rejection_reason TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS clinic_id BIGINT REFERENCES clinics(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS clinics_registration_number_idx
  ON clinics (lower(registration_number)) WHERE registration_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS clinics_public_search_idx
  ON clinics (status, lower(city), lower(region));

CREATE TABLE IF NOT EXISTS clinic_documents (
  id BIGSERIAL PRIMARY KEY,
  clinic_id BIGINT NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  status TEXT NOT NULL DEFAULT 'Pending Review'
    CHECK (status IN ('Pending Review', 'Approved', 'Rejected')),
  rejection_reason TEXT NOT NULL DEFAULT '',
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TIMESTAMPTZ
);

ALTER TABLE dentists ADD COLUMN IF NOT EXISTS clinic_id BIGINT REFERENCES clinics(id) ON DELETE SET NULL;
ALTER TABLE dentists ADD COLUMN IF NOT EXISTS user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE dentists ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE dentists ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
ALTER TABLE dentists ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dentists_clinic_id_fkey'
      AND conrelid = 'dentists'::regclass
  ) THEN
    ALTER TABLE dentists
      ADD CONSTRAINT dentists_clinic_id_fkey
      FOREIGN KEY (clinic_id) REFERENCES clinics(id) ON DELETE SET NULL;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS dentists_clinic_id_idx ON dentists(clinic_id);

ALTER TABLE clinics DROP COLUMN IF EXISTS dentist_id;

ALTER TABLE services ADD COLUMN IF NOT EXISTS clinic_id BIGINT REFERENCES clinics(id) ON DELETE CASCADE;
DROP INDEX IF EXISTS services_name_lower_idx;
CREATE UNIQUE INDEX IF NOT EXISTS services_global_name_lower_idx
  ON services (lower(name)) WHERE clinic_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS services_clinic_name_lower_idx
  ON services (clinic_id, lower(name)) WHERE clinic_id IS NOT NULL;

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS clinic_id BIGINT REFERENCES clinics(id) ON DELETE SET NULL;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS service_id BIGINT REFERENCES services(id) ON DELETE SET NULL;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS rejection_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS reschedule_date DATE;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS reschedule_time TEXT;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS reschedule_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_status_check;
ALTER TABLE appointments ADD CONSTRAINT appointments_status_check
  CHECK (status IN ('Requested', 'Scheduled', 'Reschedule Requested', 'Completed', 'Cancelled', 'Rejected'));

CREATE TABLE IF NOT EXISTS follow_ups (
  id BIGSERIAL PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  dentist_id TEXT NOT NULL REFERENCES dentists(id),
  clinic_id BIGINT REFERENCES clinics(id) ON DELETE SET NULL,
  appointment_id TEXT REFERENCES appointments(id) ON DELETE SET NULL,
  record_id TEXT REFERENCES dental_records(id) ON DELETE SET NULL,
  scheduled_date DATE NOT NULL,
  reason TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Requested'
    CHECK (status IN ('Requested', 'Scheduled', 'Completed', 'Cancelled', 'Rejected')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  rejection_reason TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  entity_type TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS notifications_user_unread_idx ON notifications (user_id, created_at DESC) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS follow_ups_patient_date_idx ON follow_ups (patient_id, scheduled_date);

CREATE INDEX IF NOT EXISTS patients_dentist_registered_idx ON patients (dentist_id, registered DESC, id);
CREATE INDEX IF NOT EXISTS appointments_date_id_idx ON appointments (date DESC, id DESC);
CREATE INDEX IF NOT EXISTS appointments_patient_date_id_idx ON appointments (patient_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS appointments_dentist_date_id_idx ON appointments (dentist_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS appointments_status_date_id_idx ON appointments (status, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS dental_records_patient_date_id_idx ON dental_records (patient_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS dental_records_dentist_date_id_idx ON dental_records (dentist_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS prescriptions_patient_date_id_idx ON prescriptions (patient_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS prescriptions_dentist_date_id_idx ON prescriptions (dentist_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS prescriptions_active_patient_idx ON prescriptions (patient_id) WHERE status = 'Active';
CREATE INDEX IF NOT EXISTS transactions_patient_date_id_idx ON transactions (patient_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS transactions_dentist_date_id_idx ON transactions (dentist_id, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS transactions_status_date_id_idx ON transactions (status, date DESC, id DESC);
CREATE INDEX IF NOT EXISTS follow_ups_dentist_date_id_idx ON follow_ups (dentist_id, scheduled_date, id);
CREATE INDEX IF NOT EXISTS follow_ups_clinic_date_id_idx ON follow_ups (clinic_id, scheduled_date, id);
CREATE INDEX IF NOT EXISTS notifications_user_created_id_idx ON notifications (user_id, created_at DESC, id DESC);

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS appointments_type_trgm_idx ON appointments USING gin (type gin_trgm_ops);
CREATE INDEX IF NOT EXISTS appointments_notes_trgm_idx ON appointments USING gin (notes gin_trgm_ops);
CREATE INDEX IF NOT EXISTS dental_records_search_trgm_idx
  ON dental_records USING gin (procedure_name gin_trgm_ops, diagnosis gin_trgm_ops, notes gin_trgm_ops);
CREATE INDEX IF NOT EXISTS prescriptions_notes_trgm_idx ON prescriptions USING gin (notes gin_trgm_ops);
CREATE INDEX IF NOT EXISTS transactions_search_trgm_idx
  ON transactions USING gin (description gin_trgm_ops, method gin_trgm_ops, status gin_trgm_ops);
CREATE INDEX IF NOT EXISTS follow_ups_search_trgm_idx
  ON follow_ups USING gin (reason gin_trgm_ops, notes gin_trgm_ops);
