-- AlterTable
ALTER TABLE "Wallet" ADD COLUMN     "isLocked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pinHash" TEXT;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "savingsJarId" TEXT,
ADD COLUMN     "targetWalletId" TEXT,
ADD COLUMN     "transferGroupId" TEXT;

-- CreateIndex
CREATE INDEX "Transaction_transferGroupId_idx" ON "Transaction"("transferGroupId");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetEnvelope_userId_categoryId_key" ON "BudgetEnvelope"("userId", "categoryId");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_targetWalletId_fkey" FOREIGN KEY ("targetWalletId") REFERENCES "Wallet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_savingsJarId_fkey" FOREIGN KEY ("savingsJarId") REFERENCES "SavingsJar"("id") ON DELETE SET NULL ON UPDATE CASCADE;
