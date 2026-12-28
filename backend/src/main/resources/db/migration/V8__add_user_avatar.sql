-- Refers to the user's stored avatar image. Every upload gets a new id. Null means there is no avatar.
ALTER TABLE users ADD COLUMN avatar_id UUID;
