CREATE TABLE dismissed_recommendations (
  anime_id INTEGER PRIMARY KEY NOT NULL CHECK (anime_id > 0),
  title_romaji TEXT NOT NULL CHECK (length(trim(title_romaji)) >= 1 AND length(title_romaji) <= 300),
  title_english TEXT CHECK (title_english IS NULL OR length(title_english) <= 300),
  dismissed_at INTEGER NOT NULL CHECK (dismissed_at >= 0)
);

CREATE TABLE recommendation_cache (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL CHECK (updated_at >= 0)
);
