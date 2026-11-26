CREATE TABLE "ZaloInventoryMessage" (
  "id" SERIAL NOT NULL,
  "accountId" TEXT NOT NULL,
  "threadId" TEXT NOT NULL,
  "msgId" TEXT NOT NULL,
  "cliMsgId" TEXT,
  "senderId" TEXT,
  "rawMessage" TEXT,
  "sentAt" TIMESTAMP(3),
  "recalledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ZaloInventoryMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ZaloInventoryMessage_accountId_threadId_msgId_key"
  ON "ZaloInventoryMessage"("accountId", "threadId", "msgId");

-- ZaloPendingImport existed via db push before its first committed migration.
CREATE TABLE IF NOT EXISTS "ZaloPendingImport" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "senderName" TEXT, "senderId" TEXT, "threadId" TEXT, "rawMessage" TEXT,
  "rawItemName" TEXT NOT NULL, "quantity" DECIMAL(65,30) NOT NULL, "unit" TEXT,
  "status" TEXT NOT NULL DEFAULT 'READY', "matchedCode" TEXT, "matchedName" TEXT, "candidates" JSONB,
  "importStatus" TEXT NOT NULL DEFAULT 'PENDING', "approvedCode" TEXT, "approvedName" TEXT,
  "purchaseOrderId" INTEGER REFERENCES "PurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "receivedDate" TEXT, "receivedTime" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "approvedAt" TIMESTAMP(3)
);
ALTER TABLE "ZaloPendingImport" ADD COLUMN "sourceId" INTEGER;
ALTER TABLE "ZaloPendingImport" ADD COLUMN "sourceItemKey" TEXT;
ALTER TABLE "ZaloPendingImport" ADD CONSTRAINT "ZaloPendingImport_sourceId_fkey"
  FOREIGN KEY ("sourceId") REFERENCES "ZaloInventoryMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "ZaloPendingImport_sourceId_sourceItemKey_key" ON "ZaloPendingImport"("sourceId", "sourceItemKey");
CREATE INDEX IF NOT EXISTS "ZaloPendingImport_importStatus_idx" ON "ZaloPendingImport"("importStatus");
