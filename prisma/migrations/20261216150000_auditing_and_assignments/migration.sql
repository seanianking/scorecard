-- CreateTable
CREATE TABLE "JudgeAgeGroup" (
    "judgeId" TEXT NOT NULL,
    "ageGroupId" TEXT NOT NULL,

    PRIMARY KEY ("judgeId", "ageGroupId"),
    CONSTRAINT "JudgeAgeGroup_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "Judge" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JudgeAgeGroup_ageGroupId_fkey" FOREIGN KEY ("ageGroupId") REFERENCES "AgeGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "JudgeEvent" (
    "judgeId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,

    PRIMARY KEY ("judgeId", "eventId"),
    CONSTRAINT "JudgeEvent_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "Judge" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JudgeEvent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL DEFAULT '',
    "action" TEXT NOT NULL,
    "judgeId" TEXT,
    "contestantId" TEXT,
    "eventId" TEXT,
    "subject" TEXT NOT NULL DEFAULT '',
    "before" TEXT NOT NULL DEFAULT '',
    "after" TEXT NOT NULL DEFAULT '',
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditEntry_pageantId_fkey" FOREIGN KEY ("pageantId") REFERENCES "Pageant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Judge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastSyncedAt" DATETIME,
    "allDivisions" BOOLEAN NOT NULL DEFAULT true,
    "allCategories" BOOLEAN NOT NULL DEFAULT true,
    "submittedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Judge_pageantId_fkey" FOREIGN KEY ("pageantId") REFERENCES "Pageant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Judge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Judge" ("createdAt", "id", "lastSyncedAt", "pageantId", "userId") SELECT "createdAt", "id", "lastSyncedAt", "pageantId", "userId" FROM "Judge";
DROP TABLE "Judge";
ALTER TABLE "new_Judge" RENAME TO "Judge";
CREATE UNIQUE INDEX "Judge_pageantId_userId_key" ON "Judge"("pageantId", "userId");
CREATE TABLE "new_Pageant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL DEFAULT '',
    "eventDate" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'SETUP',
    "resultsPublished" BOOLEAN NOT NULL DEFAULT false,
    "requirePhoto" BOOLEAN NOT NULL DEFAULT false,
    "signedOffAt" DATETIME,
    "signedOffById" TEXT,
    "signedOffName" TEXT NOT NULL DEFAULT '',
    "template" TEXT NOT NULL DEFAULT 'BLANK',
    "defaultScaleMin" REAL NOT NULL DEFAULT 1,
    "defaultScaleMax" REAL NOT NULL DEFAULT 10,
    "defaultScaleStep" REAL NOT NULL DEFAULT 0.1,
    "directorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Pageant_directorId_fkey" FOREIGN KEY ("directorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Pageant" ("createdAt", "defaultScaleMax", "defaultScaleMin", "defaultScaleStep", "description", "directorId", "eventDate", "id", "location", "name", "requirePhoto", "resultsPublished", "status", "template", "updatedAt") SELECT "createdAt", "defaultScaleMax", "defaultScaleMin", "defaultScaleStep", "description", "directorId", "eventDate", "id", "location", "name", "requirePhoto", "resultsPublished", "status", "template", "updatedAt" FROM "Pageant";
DROP TABLE "Pageant";
ALTER TABLE "new_Pageant" RENAME TO "Pageant";
CREATE INDEX "Pageant_directorId_idx" ON "Pageant"("directorId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "JudgeAgeGroup_ageGroupId_idx" ON "JudgeAgeGroup"("ageGroupId");

-- CreateIndex
CREATE INDEX "JudgeEvent_eventId_idx" ON "JudgeEvent"("eventId");

-- CreateIndex
CREATE INDEX "AuditEntry_pageantId_createdAt_idx" ON "AuditEntry"("pageantId", "createdAt");

