-- RECORDING or MATERIAL. Nullable only for files uploaded before types were checked whose extension isn't supported.
ALTER TABLE meeting_files ADD COLUMN kind VARCHAR(20);

UPDATE meeting_files SET kind = 'RECORDING'
WHERE LOWER(original_name) LIKE '%.mp4' OR LOWER(original_name) LIKE '%.webm' OR LOWER(original_name) LIKE '%.mov'
   OR LOWER(original_name) LIKE '%.mp3' OR LOWER(original_name) LIKE '%.m4a' OR LOWER(original_name) LIKE '%.wav';

UPDATE meeting_files SET kind = 'MATERIAL'
WHERE LOWER(original_name) LIKE '%.pdf' OR LOWER(original_name) LIKE '%.docx' OR LOWER(original_name) LIKE '%.pptx'
   OR LOWER(original_name) LIKE '%.xlsx' OR LOWER(original_name) LIKE '%.txt' OR LOWER(original_name) LIKE '%.md'
   OR LOWER(original_name) LIKE '%.markdown' OR LOWER(original_name) LIKE '%.png' OR LOWER(original_name) LIKE '%.jpg'
   OR LOWER(original_name) LIKE '%.jpeg';
