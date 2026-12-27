ALTER TABLE operations
  ADD COLUMN ready_version integer,
  ADD COLUMN proposal_id uuid,
  ADD COLUMN enrolment_id uuid,
  ADD COLUMN payment_id uuid,
  ADD FOREIGN KEY (school_id,proposal_id) REFERENCES proposals,
  ADD FOREIGN KEY (school_id,enrolment_id) REFERENCES enrolments,
  ADD FOREIGN KEY (school_id,payment_id) REFERENCES payments;
ALTER TABLE approvals ADD COLUMN consumed_at timestamptz;
ALTER TABLE tasks ADD COLUMN first_failure_at timestamptz;
CREATE UNIQUE INDEX pending_repair_task ON tasks(school_id,case_id,kind)
  WHERE completed_at IS NULL AND kind IN ('verify_access','deliver_notice');
CREATE UNIQUE INDEX inbox_dispatch ON outbox(school_id,message_id);
ALTER TABLE schools ADD COLUMN repair_paused boolean NOT NULL DEFAULT false;
