ALTER TABLE "Project" ADD COLUMN "composition" JSONB NOT NULL
DEFAULT '{"schemaVersion":1,"contracts":[],"drivers":[],"modules":[],"blueprints":[]}',
ADD COLUMN "compositionRevision" INTEGER NOT NULL DEFAULT 0;
