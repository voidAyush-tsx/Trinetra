ALTER TABLE cases
  ADD COLUMN first_wait_at timestamptz,
  ADD COLUMN unknown_retry_used boolean NOT NULL DEFAULT false,
  ADD COLUMN handoff_team text CHECK (handoff_team IN ('billing','support')),
  ADD CONSTRAINT valid_state CHECK (state IN (
    'open','identified','investigating','needs_identity','waiting_payment','awaiting_approval',
    'ready','executing','outcome_unknown','verifying','notice_pending','closed','explained','handoff','reopened'
  ));

ALTER TABLE case_events
  ADD COLUMN case_version integer CHECK (case_version > 0),
  ADD COLUMN details jsonb CHECK (jsonb_typeof(details) = 'object'),
  ADD UNIQUE (school_id, case_id, case_version);

-- Legacy proposals lack a trusted revision and can never authorize a repair.
ALTER TABLE proposals
  ADD COLUMN evidence_revision text CHECK (evidence_revision ~ '^[a-f0-9]{64}$'),
  ADD COLUMN case_version integer CHECK (case_version > 0);
ALTER TABLE courses ADD COLUMN requires_review boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX one_policy_recheck ON tasks(school_id, case_id)
  WHERE kind='policy_recheck' AND completed_at IS NULL;
