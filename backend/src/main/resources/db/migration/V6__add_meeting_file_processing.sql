-- Results of background processing. All nullable: they are filled in when a file leaves PROCESSING.
-- Files stored before processing existed stay READY with these columns empty.
ALTER TABLE meeting_files ADD COLUMN detected_content_type VARCHAR(255);
ALTER TABLE meeting_files ADD COLUMN duration_ms BIGINT;
ALTER TABLE meeting_files ADD COLUMN page_count INTEGER;
ALTER TABLE meeting_files ADD COLUMN failure_reason VARCHAR(255);
