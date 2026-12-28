-- Pin queued wake-ups to the original configured test mapping across restarts.
ALTER TABLE webhook_events ADD link_hash text CHECK (link_hash ~ '^[0-9a-f]{64}$');
