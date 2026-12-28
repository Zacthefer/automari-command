"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { ErrorBanner } from "@/components/layout/error-banner";
import { PageHeader } from "@/components/layout/page-header";
import { PageSkeleton } from "@/components/layout/page-skeleton";
import { ComplianceTable } from "@/components/compliance/compliance-table";
import { Button } from "@/components/ui/button";
import { usePageData } from "@/hooks/use-page-data";
import { complianceList } from "@/lib/page-data";
import { BlurFadeStack } from "@/components/ui/blur-fade";

export default function CompliancePage() {
  const { data: documents, loading, error, reload } = usePageData(complianceList);

  if (loading) return <PageSkeleton />;

  return (
    <BlurFadeStack className="space-y-6">
      <PageHeader
        title="Compliance"
        description="Track document expirations and stay audit-ready."
        action={
          <Link href="/compliance/new">
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Add Document
            </Button>
          </Link>
        }
      />
      {error ? (
        <ErrorBanner
          message="Couldn't load your documents. This list may be out of date."
          onRetry={() => reload({ showLoading: true })}
        />
      ) : null}
      {documents ? <ComplianceTable documents={documents} /> : null}
    </BlurFadeStack>
  );
}
