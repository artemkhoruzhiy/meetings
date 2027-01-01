-- The IANA zone the user sees times in. Null means "Automatic": the zone of the device.
ALTER TABLE users ADD COLUMN time_zone VARCHAR(50);
-- TWENTY_FOUR_HOUR or TWELVE_HOUR.
ALTER TABLE users ADD COLUMN time_format VARCHAR(20) NOT NULL DEFAULT 'TWENTY_FOUR_HOUR';
