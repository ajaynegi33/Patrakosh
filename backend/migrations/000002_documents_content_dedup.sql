-- Allow content-addressed SHA-256 deduplication across multiple document rows sharing one R2 blob.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_r2_object_key_key;

CREATE INDEX IF NOT EXISTS idx_documents_r2_object_key
    ON documents (r2_object_key);
