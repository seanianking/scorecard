-- AlterTable
ALTER TABLE "Feedback" ADD COLUMN "clientUpdatedAt" DATETIME;

-- AlterTable
ALTER TABLE "Judge" ADD COLUMN "lastSyncedAt" DATETIME;

-- CreateTable
CREATE TABLE "EventAgeGroup" (
    "eventId" TEXT NOT NULL,
    "ageGroupId" TEXT NOT NULL,

    PRIMARY KEY ("eventId", "ageGroupId"),
    CONSTRAINT "EventAgeGroup_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EventAgeGroup_ageGroupId_fkey" FOREIGN KEY ("ageGroupId") REFERENCES "AgeGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChecklistItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ChecklistItem_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChecklistTick" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "judgeId" TEXT NOT NULL,
    "contestantId" TEXT NOT NULL,
    "checklistItemId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChecklistTick_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "Judge" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ChecklistTick_contestantId_fkey" FOREIGN KEY ("contestantId") REFERENCES "Contestant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ChecklistTick_checklistItemId_fkey" FOREIGN KEY ("checklistItemId") REFERENCES "ChecklistItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ContestantEvent" (
    "contestantId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,

    PRIMARY KEY ("contestantId", "eventId"),
    CONSTRAINT "ContestantEvent_contestantId_fkey" FOREIGN KEY ("contestantId") REFERENCES "Contestant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContestantEvent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AgeGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minAge" INTEGER,
    "maxAge" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "AgeGroup_pageantId_fkey" FOREIGN KEY ("pageantId") REFERENCES "Pageant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_AgeGroup" ("id", "maxAge", "minAge", "name", "pageantId", "sortOrder") SELECT "id", "maxAge", "minAge", "name", "pageantId", "sortOrder" FROM "AgeGroup";
DROP TABLE "AgeGroup";
ALTER TABLE "new_AgeGroup" RENAME TO "AgeGroup";
CREATE INDEX "AgeGroup_pageantId_idx" ON "AgeGroup"("pageantId");
CREATE TABLE "new_Contestant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "userId" TEXT,
    "ageGroupId" TEXT,
    "displayName" TEXT NOT NULL DEFAULT '',
    "dateOfBirth" DATETIME,
    "contestantNumber" INTEGER,
    "photoKey" TEXT,
    "photoUpdatedAt" DATETIME,
    "registeredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Contestant_pageantId_fkey" FOREIGN KEY ("pageantId") REFERENCES "Pageant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Contestant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Contestant_ageGroupId_fkey" FOREIGN KEY ("ageGroupId") REFERENCES "AgeGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Contestant" ("ageGroupId", "contestantNumber", "createdAt", "dateOfBirth", "displayName", "id", "pageantId", "photoKey", "photoUpdatedAt", "registeredAt", "userId") SELECT "ageGroupId", "contestantNumber", "createdAt", "dateOfBirth", "displayName", "id", "pageantId", "photoKey", "photoUpdatedAt", "registeredAt", "userId" FROM "Contestant";
DROP TABLE "Contestant";
ALTER TABLE "new_Contestant" RENAME TO "Contestant";
CREATE INDEX "Contestant_ageGroupId_idx" ON "Contestant"("ageGroupId");
CREATE UNIQUE INDEX "Contestant_pageantId_userId_key" ON "Contestant"("pageantId", "userId");
CREATE UNIQUE INDEX "Contestant_pageantId_contestantNumber_key" ON "Contestant"("pageantId", "contestantNumber");
CREATE TABLE "new_Criterion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "minScore" REAL NOT NULL DEFAULT 0,
    "maxScore" REAL NOT NULL DEFAULT 10,
    "step" REAL NOT NULL DEFAULT 0.1,
    "weight" REAL NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Criterion_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Criterion" ("description", "eventId", "id", "maxScore", "name", "sortOrder", "weight") SELECT "description", "eventId", "id", "maxScore", "name", "sortOrder", "weight" FROM "Criterion";
DROP TABLE "Criterion";
ALTER TABLE "new_Criterion" RENAME TO "Criterion";
CREATE INDEX "Criterion_eventId_idx" ON "Criterion"("eventId");
CREATE TABLE "new_Event" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'COMPULSORY',
    "weight" REAL NOT NULL DEFAULT 0,
    "allAgeGroups" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Event_pageantId_fkey" FOREIGN KEY ("pageantId") REFERENCES "Pageant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Event" ("description", "id", "name", "pageantId", "sortOrder") SELECT "description", "id", "name", "pageantId", "sortOrder" FROM "Event";
DROP TABLE "Event";
ALTER TABLE "new_Event" RENAME TO "Event";
CREATE INDEX "Event_pageantId_idx" ON "Event"("pageantId");
CREATE TABLE "new_Pageant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL DEFAULT '',
    "eventDate" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'SETUP',
    "resultsPublished" BOOLEAN NOT NULL DEFAULT false,
    "requirePhoto" BOOLEAN NOT NULL DEFAULT false,
    "template" TEXT NOT NULL DEFAULT 'BLANK',
    "defaultScaleMin" REAL NOT NULL DEFAULT 1,
    "defaultScaleMax" REAL NOT NULL DEFAULT 10,
    "defaultScaleStep" REAL NOT NULL DEFAULT 0.1,
    "directorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Pageant_directorId_fkey" FOREIGN KEY ("directorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Pageant" ("createdAt", "description", "directorId", "eventDate", "id", "location", "name", "requirePhoto", "resultsPublished", "status", "updatedAt") SELECT "createdAt", "description", "directorId", "eventDate", "id", "location", "name", "requirePhoto", "resultsPublished", "status", "updatedAt" FROM "Pageant";
DROP TABLE "Pageant";
ALTER TABLE "new_Pageant" RENAME TO "Pageant";
CREATE INDEX "Pageant_directorId_idx" ON "Pageant"("directorId");
CREATE TABLE "new_QuickComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "eventId" TEXT,
    "text" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "QuickComment_pageantId_fkey" FOREIGN KEY ("pageantId") REFERENCES "Pageant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuickComment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_QuickComment" ("id", "pageantId", "sortOrder", "text") SELECT "id", "pageantId", "sortOrder", "text" FROM "QuickComment";
DROP TABLE "QuickComment";
ALTER TABLE "new_QuickComment" RENAME TO "QuickComment";
CREATE INDEX "QuickComment_pageantId_idx" ON "QuickComment"("pageantId");
CREATE INDEX "QuickComment_eventId_idx" ON "QuickComment"("eventId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
-- Data: keep existing pageants scoring exactly as before.
-- Each existing event becomes a compulsory category for all divisions, weighted by its share of the
-- old possible total (Σ maxScore × weight), so every contestant's percentage and rank is unchanged.
UPDATE "Event" SET "weight" = COALESCE(
  100.0 * (SELECT TOTAL(c."maxScore" * c."weight") FROM "Criterion" c WHERE c."eventId" = "Event"."id")
  / NULLIF((SELECT TOTAL(c2."maxScore" * c2."weight") FROM "Criterion" c2 JOIN "Event" e2 ON e2."id" = c2."eventId" WHERE e2."pageantId" = "Event"."pageantId"), 0),
  0);
-- Existing criteria were scored from 0 with up to two decimals; keep every score already given valid.
UPDATE "Criterion" SET "minScore" = 0, "step" = 0.1;
UPDATE "Criterion" SET "step" = 0.01 WHERE EXISTS (
  SELECT 1 FROM "Score" s WHERE s."criterionId" = "Criterion"."id" AND ABS(s."value" * 10 - ROUND(s."value" * 10)) > 0.000001);


-- CreateIndex
CREATE INDEX "EventAgeGroup_ageGroupId_idx" ON "EventAgeGroup"("ageGroupId");

-- CreateIndex
CREATE INDEX "ChecklistItem_eventId_idx" ON "ChecklistItem"("eventId");

-- CreateIndex
CREATE INDEX "ChecklistTick_contestantId_idx" ON "ChecklistTick"("contestantId");

-- CreateIndex
CREATE INDEX "ChecklistTick_checklistItemId_idx" ON "ChecklistTick"("checklistItemId");

-- CreateIndex
CREATE UNIQUE INDEX "ChecklistTick_judgeId_contestantId_checklistItemId_key" ON "ChecklistTick"("judgeId", "contestantId", "checklistItemId");

-- CreateIndex
CREATE INDEX "ContestantEvent_eventId_idx" ON "ContestantEvent"("eventId");

