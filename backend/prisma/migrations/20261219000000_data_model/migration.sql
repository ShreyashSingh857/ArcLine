ALTER TABLE "Project"
  ADD COLUMN "dataModel" JSONB NOT NULL DEFAULT '{"schemaVersion":1,"entities":[],"relationships":[]}',
  ADD COLUMN "dataModelRevision" INTEGER NOT NULL DEFAULT 0;
