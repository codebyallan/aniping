CREATE TABLE anime (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id > 0),
  title_romaji TEXT NOT NULL,
  title_english TEXT,
  title_native TEXT,
  cover_url TEXT,
  cover_color TEXT,
  banner_url TEXT,
  synopsis TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  format TEXT,
  season_year INTEGER,
  total_episodes INTEGER,
  duration_minutes INTEGER,
  average_score INTEGER,
  genres TEXT NOT NULL DEFAULT '[]',
  site_url TEXT NOT NULL,
  next_episode_number INTEGER,
  next_episode_airing_at INTEGER,
  streaming_episodes TEXT NOT NULL DEFAULT '[]',
  manual_watch_url TEXT,
  is_following INTEGER NOT NULL DEFAULT 1 CHECK (is_following IN (0, 1)),
  followed_at INTEGER NOT NULL,
  followed_at_episode INTEGER,
  updated_at INTEGER NOT NULL
);

CREATE TABLE episode_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  anime_id INTEGER NOT NULL REFERENCES anime (id) ON DELETE CASCADE,
  episode_number INTEGER NOT NULL CHECK (episode_number > 0),
  notified_at INTEGER NOT NULL,
  delivered INTEGER NOT NULL DEFAULT 1 CHECK (delivered IN (0, 1)),
  UNIQUE (anime_id, episode_number)
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_anime_following_airing
  ON anime (is_following, next_episode_airing_at);

CREATE INDEX idx_anime_following_title
  ON anime (is_following, title_romaji COLLATE NOCASE);
