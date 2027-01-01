-- Every token carries the version it was issued with. Raising the version invalidates all earlier tokens.
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
