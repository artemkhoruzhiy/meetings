-- Metadata only: the content lives on disk under {storage}/{meeting_id}/{id}, never under original_name.
CREATE TABLE meeting_files (
    id            UUID PRIMARY KEY,
    meeting_id    UUID         NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    size_bytes    BIGINT       NOT NULL,
    content_type  VARCHAR(255),
    status        VARCHAR(20)  NOT NULL,
    uploaded_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT fk_meeting_files_meeting FOREIGN KEY (meeting_id) REFERENCES meetings (id) ON DELETE CASCADE,
    CONSTRAINT meeting_files_size_non_negative CHECK (size_bytes >= 0)
);

CREATE INDEX idx_meeting_files_meeting_uploaded_at ON meeting_files (meeting_id, uploaded_at);
