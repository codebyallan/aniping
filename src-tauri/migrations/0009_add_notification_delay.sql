ALTER TABLE anime
  ADD COLUMN notification_delay_minutes INTEGER
  CHECK (
    notification_delay_minutes IS NULL
    OR notification_delay_minutes IN (0, 60, 180, 360, 1440)
  );

ALTER TABLE episode_notifications
  ADD COLUMN aired_at INTEGER;

UPDATE episode_notifications
SET aired_at = notified_at
WHERE delivery_status = 'pending';
