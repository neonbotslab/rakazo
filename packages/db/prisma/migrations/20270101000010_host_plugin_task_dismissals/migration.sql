ALTER TABLE "user_host_plugins"
  ADD COLUMN "dismissedTaskIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
