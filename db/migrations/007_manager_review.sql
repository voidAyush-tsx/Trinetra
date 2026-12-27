-- Legacy proposals have no frozen scope and cannot be used for new grants.
ALTER TABLE proposals
  ADD learner_id uuid, ADD order_line_id uuid, ADD course_id uuid,
  ADD term_start timestamptz, ADD term_end timestamptz, ADD reason text,
  ADD policy_rules jsonb, ADD expires_at timestamptz, ADD wall_deadline timestamptz,
  ADD FOREIGN KEY (school_id, learner_id) REFERENCES accounts,
  ADD FOREIGN KEY (school_id, order_line_id) REFERENCES order_lines,
  ADD FOREIGN KEY (school_id, course_id) REFERENCES courses;

CREATE FUNCTION freeze_review_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.action='grant' AND NEW.case_version IS NOT NULL THEN
    SELECT c.learner_id,l.id,l.course_id,l.term_start,l.term_end,c.reason,
           jsonb_build_array(r.max_grants,r.requires_confirmed_job_failure)
      INTO STRICT NEW.learner_id,NEW.order_line_id,NEW.course_id,NEW.term_start,NEW.term_end,
           NEW.reason,NEW.policy_rules
      FROM cases c JOIN order_lines l ON l.school_id=c.school_id AND l.id=c.trusted_order_line_id
        AND l.learner_id=c.learner_id
      JOIN policies r ON r.school_id=c.school_id AND r.version=NEW.policy_version
      WHERE c.school_id=NEW.school_id AND c.id=NEW.case_id AND c.version=NEW.case_version
        AND c.state='awaiting_approval';
    NEW.expires_at := NEW.created_at + interval '5 minutes';
    NEW.wall_deadline := clock_timestamp() + interval '5 minutes';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER freeze_review BEFORE INSERT ON proposals
  FOR EACH ROW EXECUTE FUNCTION freeze_review_scope();

CREATE VIEW scoped_grants AS
  SELECT p.* FROM proposals p
  JOIN cases c ON c.school_id=p.school_id AND c.id=p.case_id AND c.learner_id=p.learner_id
    AND c.trusted_order_line_id=p.order_line_id
  JOIN order_lines l ON l.school_id=p.school_id AND l.id=p.order_line_id AND l.course_id=p.course_id
    AND l.learner_id=p.learner_id AND l.term_start=p.term_start AND l.term_end=p.term_end
  JOIN policies r ON r.school_id=p.school_id AND r.version=p.policy_version
    AND jsonb_build_array(r.max_grants,r.requires_confirmed_job_failure)=p.policy_rules
  JOIN case_events e ON e.school_id=p.school_id AND e.case_id=p.case_id AND e.case_version=p.case_version
    AND e.details->'decision'->>'kind'='REVIEW' AND e.details->'decision'->>'reason'=p.reason
  JOIN evidence v ON v.school_id=p.school_id AND v.case_id=p.case_id
    AND v.id::text=e.details->'decision'->'evidenceRefs'->>0 AND v.source_revision=p.evidence_revision
  WHERE p.action='grant' AND p.wall_deadline>clock_timestamp();

ALTER TABLE approvals ADD decision_reason text CHECK (length(decision_reason) BETWEEN 1 AND 500);
CREATE TABLE review_requests (
  school_id uuid NOT NULL, manager_id uuid NOT NULL, key_hash text NOT NULL,
  approval_id uuid NOT NULL, payload_hash text NOT NULL,
  outcome text NOT NULL, code integer NOT NULL,
  PRIMARY KEY (school_id, manager_id, key_hash),
  FOREIGN KEY (school_id, manager_id) REFERENCES accounts,
  FOREIGN KEY (school_id, approval_id) REFERENCES approvals
);
