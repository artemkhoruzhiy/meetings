-- Meetings created before ownership existed have no owner to assign, so they are dropped.
DELETE FROM meetings;

ALTER TABLE meetings ADD COLUMN owner_id UUID NOT NULL;

ALTER TABLE meetings
    ADD CONSTRAINT fk_meetings_owner FOREIGN KEY (owner_id) REFERENCES users (id);

-- Every read is scoped to one owner and listed by start time.
DROP INDEX idx_meetings_starts_at;
CREATE INDEX idx_meetings_owner_starts_at ON meetings (owner_id, starts_at);
