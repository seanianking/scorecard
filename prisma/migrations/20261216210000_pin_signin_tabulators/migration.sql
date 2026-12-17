-- AlterTable
ALTER TABLE "Judge" ADD COLUMN "pinFailuresResetAt" DATETIME;
ALTER TABLE "Judge" ADD COLUMN "pinHash" TEXT;

-- AlterTable
ALTER TABLE "Pageant" ADD COLUMN "eventCode" TEXT;
ALTER TABLE "Pageant" ADD COLUMN "pinFailuresResetAt" DATETIME;

-- CreateTable
CREATE TABLE "Tabulator" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Tabulator_pageantId_fkey" FOREIGN KEY ("pageantId") REFERENCES "Pageant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Tabulator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PinAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pageantId" TEXT NOT NULL,
    "judgeId" TEXT,
    "success" BOOLEAN NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PinAttempt_pageantId_fkey" FOREIGN KEY ("pageantId") REFERENCES "Pageant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PinAttempt_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "Judge" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_User" ("createdAt", "email", "id", "name", "passwordHash") SELECT "createdAt", "email", "id", "name", "passwordHash" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Tabulator_userId_idx" ON "Tabulator"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Tabulator_pageantId_userId_key" ON "Tabulator"("pageantId", "userId");

-- CreateIndex
CREATE INDEX "PinAttempt_pageantId_createdAt_idx" ON "PinAttempt"("pageantId", "createdAt");

-- CreateIndex
CREATE INDEX "PinAttempt_judgeId_createdAt_idx" ON "PinAttempt"("judgeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Pageant_eventCode_key" ON "Pageant"("eventCode");

