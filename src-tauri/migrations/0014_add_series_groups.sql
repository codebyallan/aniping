CREATE TABLE series_groups (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) BETWEEN 1 AND 200),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 300),
  grouping_mode TEXT NOT NULL DEFAULT 'automatic' CHECK (grouping_mode IN ('automatic', 'manual')),
  updated_at INTEGER NOT NULL CHECK (updated_at >= 0)
);

CREATE TABLE series_group_members (
  group_id TEXT NOT NULL REFERENCES series_groups(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL REFERENCES anime(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0 AND position <= 500),
  PRIMARY KEY (group_id, anime_id),
  UNIQUE (anime_id)
);

CREATE INDEX idx_series_group_members_order ON series_group_members (group_id, position);
