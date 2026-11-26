-- Add feedback learning columns to ZaloPendingImport
ALTER TABLE "ZaloPendingImport" ADD COLUMN IF NOT EXISTS "lookupKey" TEXT;
ALTER TABLE "ZaloPendingImport" ADD COLUMN IF NOT EXISTS "selectedProductId" INTEGER;

-- CreateForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ZaloPendingImport_selectedProductId_fkey'
  ) THEN
    ALTER TABLE "ZaloPendingImport" ADD CONSTRAINT "ZaloPendingImport_selectedProductId_fkey"
      FOREIGN KEY ("selectedProductId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ZaloPendingImport_lookupKey_idx" ON "ZaloPendingImport"("lookupKey");
