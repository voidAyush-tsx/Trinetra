ALTER TABLE cases DROP CONSTRAINT cases_handoff_team_check,
  ADD CONSTRAINT cases_handoff_team_check CHECK (handoff_team IN ('billing','support','course admin'));
