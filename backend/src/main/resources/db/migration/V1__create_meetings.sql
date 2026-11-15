CREATE TABLE meetings (
    id          UUID PRIMARY KEY,
    title       VARCHAR(200)  NOT NULL,
    description VARCHAR(2000),
    starts_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    ends_at     TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT meetings_time_range CHECK (ends_at > starts_at)
);

CREATE INDEX idx_meetings_starts_at ON meetings (starts_at);
