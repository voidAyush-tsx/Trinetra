CREATE TABLE incidents (
  school_id uuid NOT NULL REFERENCES schools(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  group_key text NOT NULL,
  opened_at timestamptz NOT NULL,
  closed_at timestamptz,
  PRIMARY KEY (school_id, id)
);
CREATE INDEX incident_groups ON incidents(school_id, group_key, opened_at DESC);

CREATE TABLE cases (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  ref text NOT NULL,
  learner_id uuid NOT NULL,
  state text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  owner_id uuid NOT NULL,
  reason text NOT NULL,
  incident_id uuid,
  trusted_order_line_id uuid,
  matched_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  closed_at timestamptz,
  event_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, ref),
  UNIQUE (school_id, id, learner_id),
  CHECK ((trusted_order_line_id IS NULL) = (matched_at IS NULL)),
  CHECK ((state = 'closed') = (closed_at IS NOT NULL)),
  FOREIGN KEY (school_id, owner_id) REFERENCES accounts,
  FOREIGN KEY (school_id, learner_id) REFERENCES accounts,
  FOREIGN KEY (school_id, incident_id) REFERENCES incidents,
  FOREIGN KEY (school_id, trusted_order_line_id, learner_id)
    REFERENCES order_lines(school_id, id, learner_id)
);

-- The original line identifies one learner, course, cohort and original term.
-- An unverified report has no entitlement key and cannot absorb another report.
CREATE UNIQUE INDEX one_open_entitlement ON cases(school_id, trusted_order_line_id)
  WHERE closed_at IS NULL AND matched_at IS NOT NULL;
CREATE INDEX open_cases ON cases(school_id, learner_id, updated_at DESC) WHERE closed_at IS NULL;

CREATE TABLE case_triggers (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid,
  learner_id uuid NOT NULL,
  source text NOT NULL,
  source_ref text NOT NULL,
  report text NOT NULL,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, source, source_ref),
  FOREIGN KEY (school_id, learner_id) REFERENCES accounts,
  FOREIGN KEY (school_id, case_id, learner_id) REFERENCES cases(school_id, id, learner_id)
);

CREATE TABLE case_events (
  school_id uuid NOT NULL,
  case_id uuid NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  kind text NOT NULL,
  occurred_at timestamptz NOT NULL,
  PRIMARY KEY (school_id, case_id, sequence),
  FOREIGN KEY (school_id, case_id) REFERENCES cases
);

-- The parent update serializes concurrent appends and rolls back with the insert.
CREATE FUNCTION assign_case_sequence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE cases SET event_count = event_count + 1
    WHERE school_id = NEW.school_id AND id = NEW.case_id
    RETURNING event_count INTO NEW.sequence;
  IF NOT FOUND THEN
    RAISE foreign_key_violation USING MESSAGE = 'Unknown scoped case';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER sequence_case_events BEFORE INSERT ON case_events
  FOR EACH ROW EXECUTE FUNCTION assign_case_sequence();

CREATE TABLE evidence (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL,
  source text NOT NULL,
  ref text NOT NULL,
  observed_at timestamptz NOT NULL,
  source_revision text NOT NULL,
  value jsonb NOT NULL CHECK (jsonb_typeof(value) = 'object' AND octet_length(value::text) <= 2048),
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, case_id) REFERENCES cases
);

CREATE TABLE proposals (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL,
  policy_version integer NOT NULL,
  action text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, case_id) REFERENCES cases,
  FOREIGN KEY (school_id, policy_version) REFERENCES policies
);

CREATE TABLE approvals (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  deadline_at timestamptz NOT NULL,
  decided_at timestamptz,
  decided_by uuid,
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, proposal_id) REFERENCES proposals,
  FOREIGN KEY (school_id, decided_by) REFERENCES accounts
);
CREATE INDEX pending_approvals ON approvals(school_id, deadline_at) WHERE status = 'pending';

CREATE TABLE operations (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL,
  operation_key text NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL,
  completed_at timestamptz,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, operation_key),
  FOREIGN KEY (school_id, case_id) REFERENCES cases
);

CREATE TABLE inbox_messages (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL,
  learner_id uuid NOT NULL,
  purpose text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL,
  delivered_at timestamptz,
  receipt_ref text,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, case_id, purpose),
  FOREIGN KEY (school_id, case_id, learner_id) REFERENCES cases(school_id, id, learner_id)
);

CREATE TABLE outbox (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  sent_at timestamptz,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, message_id),
  FOREIGN KEY (school_id, message_id) REFERENCES inbox_messages
);

CREATE TABLE tasks (
  school_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL,
  kind text NOT NULL,
  run_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_owner text,
  lease_expires_at timestamptz,
  completed_at timestamptz,
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, case_id) REFERENCES cases
);
CREATE INDEX runnable_tasks ON tasks(school_id, run_at, lease_expires_at) WHERE completed_at IS NULL;
