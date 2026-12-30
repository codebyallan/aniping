ALTER TABLE anime ADD COLUMN completed_at INTEGER CHECK (completed_at IS NULL OR completed_at >= 0);
ALTER TABLE anime ADD COLUMN completion_source TEXT CHECK (completion_source IS NULL OR completion_source IN ('auto', 'manual'));
ALTER TABLE anime ADD COLUMN completion_manual_override INTEGER NOT NULL DEFAULT 0 CHECK (completion_manual_override IN (0, 1));

CREATE INDEX idx_anime_completed_at ON anime (completed_at DESC) WHERE completed_at IS NOT NULL;
