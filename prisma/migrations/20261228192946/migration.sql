-- DropForeignKey
ALTER TABLE "financial_attachments" DROP CONSTRAINT "financial_attachments_quotationId_fkey";

-- DropForeignKey
ALTER TABLE "financial_attachments" DROP CONSTRAINT "financial_attachments_recordId_fkey";

-- DropForeignKey
ALTER TABLE "financial_records" DROP CONSTRAINT "financial_records_quotationId_fkey";

-- AddForeignKey
ALTER TABLE "financial_records" ADD CONSTRAINT "financial_records_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_attachments" ADD CONSTRAINT "financial_attachments_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_attachments" ADD CONSTRAINT "financial_attachments_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "financial_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;
