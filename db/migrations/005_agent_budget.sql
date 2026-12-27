-- Reserve requests before network I/O, independently of decision rollback.
ALTER TABLE cases ADD COLUMN model_requests integer NOT NULL DEFAULT 0 CHECK (model_requests >= 0);
