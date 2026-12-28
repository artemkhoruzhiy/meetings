-- The name shown for the user. Null means none is set, and the login is shown instead.
ALTER TABLE users ADD COLUMN display_name VARCHAR(50);
