ALTER TABLE episode_notifications
  ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'unknown'
  CHECK (delivery_status IN ('pending', 'delivered', 'failed', 'skipped', 'unknown'));

UPDATE episode_notifications
SET delivery_status = CASE WHEN delivered = 1 THEN 'unknown' ELSE 'skipped' END;

UPDATE episode_notifications
SET delivered = 0
WHERE delivery_status = 'unknown';
