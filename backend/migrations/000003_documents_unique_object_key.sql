-- Enforce 1-to-1 ownership between documents rows and server-generated R2 UUID keys.
DROP INDEX IF EXISTS idx_documents_r2_object_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_r2_object_key_unique
    ON documents (r2_object_key);
