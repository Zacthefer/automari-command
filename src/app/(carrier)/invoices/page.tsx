"use client";

import { ErrorBanner } from "@/components/layout/error-banner";
import { PageHeader } from "@/components/layout/page-header";
import { PageSkeleton } from "@/components/layout/page-skeleton";
import { InvoiceTable } from "@/components/invoices/invoice-table";
import { usePageData } from "@/hooks/use-page-data";
import { invoiceList } from "@/lib/page-data";
import { BlurFadeStack } from "@/components/ui/blur-fade";

export default function InvoicesPage() {
  const { data: invoices, loading, error, reload } = usePageData(invoiceList);

  if (loading) return <PageSkeleton />;

  return (
    <BlurFadeStack className="space-y-6">
      <PageHeader
        title="Invoices"
        description="All invoices generated from processed BOLs."
      />
      {error ? (
        <ErrorBanner
          message="Couldn't load your invoices. This list may be out of date."
          onRetry={() => reload({ showLoading: true })}
        />
      ) : null}
      {invoices ? <InvoiceTable invoices={invoices} /> : null}
    </BlurFadeStack>
  );
}
