-- A single purchase may require review even on a generally unrestricted course.
ALTER TABLE order_lines ADD COLUMN requires_review boolean NOT NULL DEFAULT false;
