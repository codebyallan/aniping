ALTER TABLE anime
  ADD COLUMN manual_watch_label TEXT
  CHECK (
    manual_watch_label IS NULL OR
    (length(manual_watch_label) BETWEEN 1 AND 80 AND length(trim(manual_watch_label)) >= 1)
  );
