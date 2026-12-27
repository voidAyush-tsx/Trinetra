ALTER TABLE tasks
  ADD COLUMN task_key uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN review_ref uuid,
  ADD COLUMN failures integer NOT NULL DEFAULT 0,
  ADD UNIQUE (task_key),
  ADD FOREIGN KEY (school_id,review_ref) REFERENCES approvals;
CREATE UNIQUE INDEX one_workflow_run ON tasks(school_id,case_id)
  WHERE kind='workflow' AND completed_at IS NULL;
CREATE UNIQUE INDEX one_review_per_version ON proposals(school_id,case_id,case_version)
  WHERE case_version IS NOT NULL;
ALTER TABLE cases ADD COLUMN course_hint uuid;
CREATE TABLE submissions (
  school_id uuid NOT NULL,
  learner_id uuid NOT NULL,
  key_hash text NOT NULL,
  payload_hash text NOT NULL,
  case_id uuid NOT NULL,
  PRIMARY KEY (school_id,learner_id,key_hash),
  FOREIGN KEY (school_id,case_id,learner_id) REFERENCES cases(school_id,id,learner_id)
);
CREATE TABLE api_limits (
  school_id uuid NOT NULL,
  account_id uuid NOT NULL,
  mutation boolean NOT NULL,
  window_start timestamptz NOT NULL,
  requests integer NOT NULL,
  PRIMARY KEY (school_id,account_id,mutation),
  FOREIGN KEY (school_id,account_id) REFERENCES accounts
);
