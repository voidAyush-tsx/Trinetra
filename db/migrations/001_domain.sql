CREATE TABLE schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text NOT NULL UNIQUE
);

CREATE TABLE accounts (
  school_id uuid NOT NULL REFERENCES schools(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  ref text NOT NULL,
  role text NOT NULL CHECK (role IN ('learner', 'manager', 'operator')),
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, ref),
  UNIQUE (school_id, id, role)
);

CREATE TABLE sessions (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  token_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, account_id) REFERENCES accounts,
  UNIQUE (school_id, token_hash),
  CHECK (expires_at > created_at)
);

CREATE TABLE courses (
  school_id uuid NOT NULL REFERENCES schools(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  ref text NOT NULL,
  title text NOT NULL,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, ref)
);

CREATE TABLE lessons (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL,
  ref text NOT NULL,
  title text NOT NULL,
  is_preview boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT false,
  release_at timestamptz NOT NULL,
  prerequisite_id uuid,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, course_id, ref),
  UNIQUE (school_id, course_id, id),
  FOREIGN KEY (school_id, course_id) REFERENCES courses,
  FOREIGN KEY (school_id, course_id, prerequisite_id) REFERENCES lessons(school_id, course_id, id),
  CHECK (prerequisite_id <> id)
);

CREATE TABLE orders (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  ref text NOT NULL,
  learner_id uuid NOT NULL,
  learner_role text GENERATED ALWAYS AS ('learner'::text) STORED,
  purchased_at timestamptz NOT NULL,
  cancelled_at timestamptz,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, ref),
  UNIQUE (school_id, id, learner_id),
  FOREIGN KEY (school_id, learner_id, learner_role) REFERENCES accounts(school_id, id, role)
);
CREATE INDEX orders_by_learner ON orders(school_id, learner_id, purchased_at DESC);

CREATE TABLE order_lines (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  ref text NOT NULL,
  order_id uuid NOT NULL,
  learner_id uuid NOT NULL,
  course_id uuid NOT NULL,
  cohort text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  term_start timestamptz NOT NULL,
  term_end timestamptz NOT NULL,
  CHECK (term_start < term_end),
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, ref),
  UNIQUE (school_id, id, learner_id),
  UNIQUE (school_id, id, order_id, course_id),
  UNIQUE (school_id, id, learner_id, course_id, cohort, term_start, term_end),
  FOREIGN KEY (school_id, order_id, learner_id) REFERENCES orders(school_id, id, learner_id),
  FOREIGN KEY (school_id, course_id) REFERENCES courses
);
CREATE INDEX lines_by_order ON order_lines(school_id, order_id, learner_id);

CREATE TABLE payments (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  provider_account text NOT NULL,
  provider_mode text NOT NULL CHECK (provider_mode IN ('fixture', 'razorpay_test')),
  provider_payment_ref text NOT NULL,
  provider_order_ref text NOT NULL,
  status text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  captured boolean NOT NULL,
  captured_at timestamptz,
  amount_refunded integer NOT NULL DEFAULT 0 CHECK (amount_refunded BETWEEN 0 AND amount_paise),
  refund_pending boolean NOT NULL DEFAULT false,
  disputed boolean NOT NULL DEFAULT false,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, provider_account, provider_mode, provider_payment_ref),
  UNIQUE (school_id, id, order_id, provider_account, provider_mode),
  FOREIGN KEY (school_id, order_id) REFERENCES orders
);
CREATE INDEX payments_by_order ON payments(school_id, order_id);

CREATE TABLE risk_flags (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  kind text NOT NULL,
  flagged_at timestamptz NOT NULL,
  cleared_at timestamptz,
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, order_id) REFERENCES orders
);

CREATE TABLE enrolments (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_line_id uuid NOT NULL,
  learner_id uuid NOT NULL,
  course_id uuid NOT NULL,
  cohort text NOT NULL,
  term_start timestamptz NOT NULL,
  term_end timestamptz NOT NULL,
  granted_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, order_line_id, term_start, term_end),
  FOREIGN KEY (school_id, order_line_id, learner_id, course_id, cohort, term_start, term_end)
    REFERENCES order_lines(school_id, id, learner_id, course_id, cohort, term_start, term_end)
);

-- Independent deny-only source. It cannot manufacture an access grant.
CREATE TABLE permission_overrides (
  school_id uuid NOT NULL,
  learner_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  reason text NOT NULL,
  PRIMARY KEY (school_id, learner_id, lesson_id),
  FOREIGN KEY (school_id, learner_id) REFERENCES accounts,
  FOREIGN KEY (school_id, lesson_id) REFERENCES lessons
);

CREATE TABLE policies (
  school_id uuid NOT NULL REFERENCES schools(id),
  version integer NOT NULL CHECK (version > 0),
  effective_at timestamptz NOT NULL,
  max_grants integer NOT NULL CHECK (max_grants IN (0, 1)),
  requires_confirmed_job_failure boolean NOT NULL,
  PRIMARY KEY (school_id, version)
);

CREATE TABLE webhook_events (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  provider_account text NOT NULL,
  provider_mode text NOT NULL CHECK (provider_mode IN ('fixture', 'razorpay_test')),
  provider_event_ref text NOT NULL,
  payment_id uuid,
  order_id uuid,
  course_id uuid,
  job_ref text,
  received_at timestamptz NOT NULL,
  ack_http_status integer CHECK (ack_http_status BETWEEN 100 AND 599),
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, provider_account, provider_mode, provider_event_ref),
  UNIQUE (school_id, id, order_id, course_id, job_ref),
  CHECK (payment_id IS NULL OR order_id IS NOT NULL),
  FOREIGN KEY (school_id, order_id) REFERENCES orders,
  FOREIGN KEY (school_id, course_id) REFERENCES courses,
  FOREIGN KEY (school_id, payment_id, order_id, provider_account, provider_mode)
    REFERENCES payments(school_id, id, order_id, provider_account, provider_mode)
);

CREATE TABLE job_history (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  webhook_id uuid NOT NULL,
  job_ref text NOT NULL,
  order_id uuid NOT NULL,
  order_line_id uuid NOT NULL,
  course_id uuid NOT NULL,
  status text NOT NULL,
  failure_code text,
  observed_at timestamptz NOT NULL,
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, order_line_id, order_id, course_id)
    REFERENCES order_lines(school_id, id, order_id, course_id),
  FOREIGN KEY (school_id, webhook_id, order_id, course_id, job_ref)
    REFERENCES webhook_events(school_id, id, order_id, course_id, job_ref)
);
CREATE INDEX jobs_by_line ON job_history(school_id, order_line_id, observed_at DESC);
