ALTER TABLE job_history ADD job_version text NOT NULL DEFAULT 'v1';
ALTER TABLE cases ADD monitor_only boolean NOT NULL DEFAULT false;
ALTER TABLE incidents ADD owner_id uuid, ADD lifted_by uuid, ADD lift_reason text,
  ADD FOREIGN KEY(school_id,owner_id) REFERENCES accounts,
  ADD FOREIGN KEY(school_id,lifted_by) REFERENCES accounts;
CREATE UNIQUE INDEX one_active_group ON incidents(school_id,group_key) WHERE closed_at IS NULL;

CREATE TABLE detections (
  school_id uuid NOT NULL, order_id uuid NOT NULL, case_id uuid NOT NULL,
  group_key text, failed_at timestamptz, checked_at timestamptz NOT NULL,
  incident_id uuid, acknowledgement integer,
  PRIMARY KEY(school_id,order_id),
  FOREIGN KEY(school_id,order_id) REFERENCES orders,
  FOREIGN KEY(school_id,case_id) REFERENCES cases,
  FOREIGN KEY(school_id,incident_id) REFERENCES incidents
);
CREATE INDEX detection_window ON detections(school_id,group_key,failed_at);
CREATE TABLE monitor_tasks (
  school_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(), order_id uuid NOT NULL,
  event_id uuid, run_at timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 0,
  done_at timestamptz, PRIMARY KEY(school_id,id), UNIQUE(school_id,event_id),
  FOREIGN KEY(school_id,event_id) REFERENCES webhook_events,
  FOREIGN KEY(school_id,order_id) REFERENCES orders
);
CREATE UNIQUE INDEX one_scan ON monitor_tasks(school_id,order_id)
  WHERE event_id IS NULL AND done_at IS NULL AND attempts<3;
CREATE INDEX due_monitor ON monitor_tasks(school_id,run_at) WHERE done_at IS NULL AND attempts<3;
CREATE TABLE scan_cursors (
  school_id uuid PRIMARY KEY REFERENCES schools, due_at timestamptz NOT NULL,
  last_at timestamptz, last_id uuid, until_at timestamptz
);
CREATE INDEX recent_orders ON orders(school_id,purchased_at,id);
CREATE TABLE demo_runs (
  school_id uuid NOT NULL, id uuid DEFAULT gen_random_uuid(), learner_id uuid NOT NULL,
  scenario text NOT NULL, fault text, PRIMARY KEY(school_id,id), UNIQUE(school_id,learner_id),
  FOREIGN KEY(school_id,learner_id) REFERENCES accounts
);

CREATE FUNCTION paused_group(tenant uuid, line uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM job_history j JOIN incidents i ON i.school_id=j.school_id
    AND i.group_key=j.course_id::text||':'||j.job_version AND i.closed_at IS NULL
    WHERE j.school_id=tenant AND j.order_line_id=line AND j.status='failed')
$$;
