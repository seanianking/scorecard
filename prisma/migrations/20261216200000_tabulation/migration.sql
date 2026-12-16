-- CreateTable
CREATE TABLE "Award" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'OVERALL',
    "eventId" TEXT,
    "allAgeGroups" BOOLEAN NOT NULL DEFAULT true,
    "places" INTEGER NOT NULL DEFAULT 1,
    "exclusive" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Award_pageantId_fkey" FOREIGN KEY ("pageantId") REFERENCES "Pageant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Award_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AwardAgeGroup" (
    "awardId" TEXT NOT NULL,
    "ageGroupId" TEXT NOT NULL,

    PRIMARY KEY ("awardId", "ageGroupId"),
    CONSTRAINT "AwardAgeGroup_awardId_fkey" FOREIGN KEY ("awardId") REFERENCES "Award" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AwardAgeGroup_ageGroupId_fkey" FOREIGN KEY ("ageGroupId") REFERENCES "AgeGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "directorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Pageant_directorId_fkey" FOREIGN KEY ("directorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Pageant" ("createdAt", "defaultScaleMax", "defaultScaleMin", "defaultScaleStep", "description", "directorId", "eventDate", "id", "location", "name", "requirePhoto", "resultsPublished", "signedOffAt", "signedOffById", "signedOffName", "status", "template", "updatedAt") SELECT "createdAt", "defaultScaleMax", "defaultScaleMin", "defaultScaleStep", "description", "directorId", "eventDate", "id", "location", "name", "requirePhoto", "resultsPublished", "signedOffAt", "signedOffById", "signedOffName", "status", "template", "updatedAt" FROM "Pageant";
DROP TABLE "Pageant";
ALTER TABLE "new_Pageant" RENAME TO "Pageant";
CREATE INDEX "Pageant_directorId_idx" ON "Pageant"("directorId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Award_pageantId_idx" ON "Award"("pageantId");

-- CreateIndex
CREATE INDEX "AwardAgeGroup_ageGroupId_idx" ON "AwardAgeGroup"("ageGroupId");

