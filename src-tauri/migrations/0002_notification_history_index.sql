CREATE INDEX idx_episode_notifications_anime
  ON episode_notifications (anime_id, notified_at DESC);
