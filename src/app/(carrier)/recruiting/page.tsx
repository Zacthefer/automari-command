"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageSkeleton } from "@/components/layout/page-skeleton";
import { ApplicantTable } from "@/components/recruiting/applicant-table";
import { Button } from "@/components/ui/button";
import { usePageData } from "@/hooks/use-page-data";
import { applicantList } from "@/lib/page-data";
import type { ApplicantStatus } from "@/types";
import { cn } from "@/lib/utils";
import { BlurFadeStack } from "@/components/ui/blur-fade";

const statusFilters: { value: ApplicantStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "new", label: "New" },
  { value: "screening", label: "Screening" },
  { value: "qualified", label: "Qualified" },
  { value: "rejected", label: "Rejected" },
  { value: "hired", label: "Hired" },
];

export default function RecruitingPage() {
  const [statusFilter, setStatusFilter] = useState<ApplicantStatus | "all">(
    "all"
  );

  const source = useMemo(() => applicantList(statusFilter), [statusFilter]);
  const { data: applicants, loading, error } = usePageData(source);

  if (loading) return <PageSkeleton />;

  return (
    <BlurFadeStack className="space-y-6">
      <PageHeader
        title="Driver Recruiting"
        description="Track inbound driver applicants and move them through your hiring pipeline."
        action={
          <Link href="/recruiting/new">
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Add Applicant
            </Button>
          </Link>
        }
      />

      <div className="flex flex-wrap gap-2">
        {statusFilters.map((filter) => (
          <button
            key={filter.value}
            type="button"
            onClick={() => setStatusFilter(filter.value)}
            className={cn(
              "rounded-full px-3 py-1 text-sm font-medium transition-colors",
              statusFilter === filter.value
                ? "bg-[var(--brand-cyan)] text-[#001018]"
                : "bg-card text-muted-foreground border border-border shadow-[var(--shadow-elevated-1)] hover:text-foreground"
            )}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {applicants ? <ApplicantTable applicants={applicants} /> : null}
    </BlurFadeStack>
  );
}
