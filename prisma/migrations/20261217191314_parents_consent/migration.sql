-- CreateTable
CREATE TABLE "Consent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contestantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "text" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "signedName" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'ONLINE',
    "recordedById" TEXT,
    "recordedByName" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Consent_contestantId_fkey" FOREIGN KEY ("contestantId") REFERENCES "Contestant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Contestant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "userId" TEXT,
    "holderRelation" TEXT,
    "guardianName" TEXT NOT NULL DEFAULT '',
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
CREATE INDEX "Contestant_pageantId_userId_idx" ON "Contestant"("pageantId", "userId");
CREATE INDEX "Contestant_ageGroupId_idx" ON "Contestant"("ageGroupId");
CREATE UNIQUE INDEX "Contestant_pageantId_contestantNumber_key" ON "Contestant"("pageantId", "contestantNumber");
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
    "dropHighLow" BOOLEAN NOT NULL DEFAULT false,
    "tieBreakEventIds" TEXT NOT NULL DEFAULT '[]',
    "eventCode" TEXT,
    "pinFailuresResetAt" DATETIME,
    "tabletUnlockCode" TEXT,
    "waiverText" TEXT NOT NULL DEFAULT '',
    "directorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Pageant_directorId_fkey" FOREIGN KEY ("directorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Pageant" ("createdAt", "defaultScaleMax", "defaultScaleMin", "defaultScaleStep", "description", "directorId", "dropHighLow", "eventCode", "eventDate", "id", "location", "name", "pinFailuresResetAt", "requirePhoto", "resultsPublished", "signedOffAt", "signedOffById", "signedOffName", "status", "tabletUnlockCode", "template", "tieBreakEventIds", "updatedAt") SELECT "createdAt", "defaultScaleMax", "defaultScaleMin", "defaultScaleStep", "description", "directorId", "dropHighLow", "eventCode", "eventDate", "id", "location", "name", "pinFailuresResetAt", "requirePhoto", "resultsPublished", "signedOffAt", "signedOffById", "signedOffName", "status", "tabletUnlockCode", "template", "tieBreakEventIds", "updatedAt" FROM "Pageant";
DROP TABLE "Pageant";
ALTER TABLE "new_Pageant" RENAME TO "Pageant";
CREATE UNIQUE INDEX "Pageant_eventCode_key" ON "Pageant"("eventCode");
CREATE INDEX "Pageant_directorId_idx" ON "Pageant"("directorId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Consent_contestantId_kind_createdAt_idx" ON "Consent"("contestantId", "kind", "createdAt");
