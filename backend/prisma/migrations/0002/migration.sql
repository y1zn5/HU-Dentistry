CREATE TABLE "Reference" ("key" text PRIMARY KEY,"file" text UNIQUE NOT NULL, "hash" text NOT NULL,"dimensions" jsonb NOT NULL,"created" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
ALTER TABLE "Preset" ADD COLUMN "reference" text REFERENCES "Reference"("key") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX certificate_name_search ON "Certificate" USING gin ("name" gin_trgm_ops);
CREATE INDEX certificate_recent ON "Certificate" ("created","code");
CREATE INDEX event_actor ON "Event" ("actor");
CREATE INDEX batch_recent ON "Batch" ("created");
