-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "State" AS ENUM ('Draft', 'Pending', 'Active', 'Revoked', 'Replaced');

-- CreateTable
CREATE TABLE "Role" (
    "name" TEXT NOT NULL,
    "grants" TEXT[],

    CONSTRAINT "Role_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" UUID NOT NULL,
    "login" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "role" TEXT NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Kind" (
    "name" TEXT NOT NULL,

    CONSTRAINT "Kind_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "Certificate" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "qualification" TEXT,
    "graduation" TEXT,
    "issued" TEXT NOT NULL,
    "expires" TEXT,
    "extra" JSONB NOT NULL,
    "state" "State" NOT NULL DEFAULT 'Draft',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "preparer" UUID NOT NULL,
    "original" TEXT NOT NULL,
    "originalHash" TEXT NOT NULL,
    "dimensions" JSONB NOT NULL,
    "final" TEXT,
    "finalHash" TEXT,
    "placement" JSONB,
    "preset" TEXT,
    "snapshot" JSONB,
    "successor" TEXT,
    "batch" TEXT,
    "filename" TEXT,
    "error" TEXT,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Preset" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "dimensions" JSONB NOT NULL,
    "placement" JSONB NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "author" UUID NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Preset_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Batch" (
    "key" TEXT NOT NULL,
    "owner" UUID NOT NULL,
    "preset" TEXT NOT NULL,
    "manifest" JSONB NOT NULL,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Batch_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "actor" UUID,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "detail" TEXT,
    "request" TEXT,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Statistic" (
    "day" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Statistic_pkey" PRIMARY KEY ("day","status")
);

-- CreateTable
CREATE TABLE "Settings" (
    "key" TEXT NOT NULL DEFAULT 'main',
    "separate" BOOLEAN NOT NULL DEFAULT true,
    "zone" TEXT NOT NULL DEFAULT 'Asia/Amman',

    CONSTRAINT "Settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Employee_login_key" ON "Employee"("login");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_code_key" ON "Certificate"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_url_key" ON "Certificate"("url");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_original_key" ON "Certificate"("original");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_final_key" ON "Certificate"("final");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_successor_key" ON "Certificate"("successor");

-- CreateIndex
CREATE INDEX "Certificate_state_expires_idx" ON "Certificate"("state", "expires");

-- CreateIndex
CREATE INDEX "Certificate_created_idx" ON "Certificate"("created");

-- CreateIndex
CREATE INDEX "Certificate_issued_idx" ON "Certificate"("issued");

-- CreateIndex
CREATE INDEX "Certificate_type_idx" ON "Certificate"("type");

-- CreateIndex
CREATE INDEX "Certificate_graduation_idx" ON "Certificate"("graduation");

-- CreateIndex
CREATE INDEX "Certificate_qualification_idx" ON "Certificate"("qualification");

-- CreateIndex
CREATE INDEX "Certificate_name_idx" ON "Certificate"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_batch_filename_key" ON "Certificate"("batch", "filename");

-- CreateIndex
CREATE UNIQUE INDEX "Preset_name_version_key" ON "Preset"("name", "version");

-- CreateIndex
CREATE INDEX "Event_target_created_idx" ON "Event"("target", "created");

-- CreateIndex
CREATE INDEX "Event_created_idx" ON "Event"("created");

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_role_fkey" FOREIGN KEY ("role") REFERENCES "Role"("name") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_type_fkey" FOREIGN KEY ("type") REFERENCES "Kind"("name") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_preparer_fkey" FOREIGN KEY ("preparer") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_preset_fkey" FOREIGN KEY ("preset") REFERENCES "Preset"("key") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_successor_fkey" FOREIGN KEY ("successor") REFERENCES "Certificate"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_batch_fkey" FOREIGN KEY ("batch") REFERENCES "Batch"("key") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Preset" ADD CONSTRAINT "Preset_author_fkey" FOREIGN KEY ("author") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Batch" ADD CONSTRAINT "Batch_owner_fkey" FOREIGN KEY ("owner") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Batch" ADD CONSTRAINT "Batch_preset_fkey" FOREIGN KEY ("preset") REFERENCES "Preset"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_actor_fkey" FOREIGN KEY ("actor") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_target_fkey" FOREIGN KEY ("target") REFERENCES "Certificate"("code") ON DELETE SET NULL ON UPDATE CASCADE;
INSERT INTO "Role" VALUES ('Super',ARRAY['write','approve','files','reports','audit','manage']),('Officer',ARRAY['write','files']),('Approver',ARRAY['approve','files']),('Auditor',ARRAY['reports','audit']);
INSERT INTO "Settings" ("key") VALUES ('main');
INSERT INTO "Kind" VALUES ('Graduation'),('Academic Qualification'),('Micro-Credential'),('Training'),('Course Completion'),('Workshop'),('Attendance'),('Professional Development'),('Other');
ALTER TABLE "Certificate" ADD CHECK (state='Draft' OR ("final" IS NOT NULL AND "finalHash" IS NOT NULL AND placement IS NOT NULL)), ADD CHECK (state IN ('Draft','Pending') OR snapshot IS NOT NULL);
CREATE FUNCTION guard_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR TG_TABLE_NAME='Event' THEN RAISE EXCEPTION 'Protected record'; END IF;
 IF OLD.code<>NEW.code OR OLD.url<>NEW.url OR OLD.original<>NEW.original OR (OLD.state<>'Draft' AND (to_jsonb(OLD)-ARRAY['state','snapshot','successor','revision']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['state','snapshot','successor','revision'])) OR (OLD.snapshot IS NOT NULL AND NEW.snapshot IS DISTINCT FROM OLD.snapshot) THEN RAISE EXCEPTION 'Immutable issuance'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_record BEFORE UPDATE OR DELETE ON "Certificate" FOR EACH ROW EXECUTE FUNCTION guard_record();
CREATE TRIGGER protect_event BEFORE UPDATE OR DELETE ON "Event" FOR EACH ROW EXECUTE FUNCTION guard_record();
