CREATE TABLE "run_routines" (
  "routineId" TEXT NOT NULL REFERENCES "routines"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "runId" TEXT NOT NULL REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("routineId", "runId")
);

CREATE INDEX "run_routines_runId_idx" ON "run_routines" ("runId");

ALTER TABLE "run_routines" ENABLE ROW LEVEL SECURITY;
CREATE POLICY run_routines_tenant ON "run_routines" USING (EXISTS (
  SELECT 1 FROM "runs" r JOIN "routines" rt
    ON rt."spaceId" = r."spaceId" AND rt."botId" = r."botId"
  WHERE r."id" = "run_routines"."runId" AND rt."id" = "run_routines"."routineId"
    AND r."spaceId" = NULLIF(current_setting('app.space_id', true), '')
));
CREATE POLICY run_routines_system ON "run_routines" USING ((SELECT app_rls_bypass()));

ALTER TABLE "steering_messages" ADD COLUMN "routineIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
