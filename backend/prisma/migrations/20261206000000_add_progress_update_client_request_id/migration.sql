-- AlterTable
ALTER TABLE "progress_updates" ADD COLUMN     "clientRequestId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "progress_updates_authorId_clientRequestId_key" ON "progress_updates"("authorId", "clientRequestId");
