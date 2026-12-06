-- Per-user daily computer time is summed from computer_runs inside each reset window.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "computer_runs_userId_startedAt_billed_idx"
  ON "computer_runs" ("userId", "startedAt")
  WHERE "userId" IS NOT NULL AND "kind" <> 'desktop' AND "ownConnection" = false;