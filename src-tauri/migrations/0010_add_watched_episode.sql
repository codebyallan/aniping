ALTER TABLE anime
  ADD COLUMN last_watched_episode INTEGER NOT NULL DEFAULT 0
  CHECK (last_watched_episode >= 0 AND last_watched_episode <= 20000);
