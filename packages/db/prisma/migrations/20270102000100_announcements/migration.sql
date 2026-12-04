-- Additive: the previous release never reads these tables.
CREATE TABLE "announcements" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'banner',
    "titleHe" TEXT,
    "titleEn" TEXT,
    "bodyHe" TEXT,
    "bodyEn" TEXT,
    "userId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "announcement_dismissals" (
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dismissedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcement_dismissals_pkey" PRIMARY KEY ("announcementId","userId")
);

CREATE TABLE "user_restrictions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reasonHe" TEXT,
    "reasonEn" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "liftedAt" TIMESTAMP(3),
    "appealText" TEXT,
    "appealedAt" TIMESTAMP(3),

    CONSTRAINT "user_restrictions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "announcements_userId_idx" ON "announcements"("userId");
CREATE INDEX "announcements_createdAt_idx" ON "announcements"("createdAt");
CREATE INDEX "announcement_dismissals_userId_idx" ON "announcement_dismissals"("userId");
CREATE INDEX "user_restrictions_userId_idx" ON "user_restrictions"("userId");

ALTER TABLE "announcements" ADD CONSTRAINT "announcements_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "announcement_dismissals" ADD CONSTRAINT "announcement_dismissals_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "announcement_dismissals" ADD CONSTRAINT "announcement_dismissals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_restrictions" ADD CONSTRAINT "user_restrictions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- System-only: every read names its audience and runs as system, as with push_registrations.
ALTER TABLE "announcements" ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcements_system ON "announcements" USING ((SELECT app_rls_bypass()));
ALTER TABLE "announcement_dismissals" ENABLE ROW LEVEL SECURITY;
CREATE POLICY announcement_dismissals_system ON "announcement_dismissals" USING ((SELECT app_rls_bypass()));
ALTER TABLE "user_restrictions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_restrictions_system ON "user_restrictions" USING ((SELECT app_rls_bypass()));
