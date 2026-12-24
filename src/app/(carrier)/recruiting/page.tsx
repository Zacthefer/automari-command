"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageSkeleton } from "@/components/layout/page-skeleton";
import { ApplicantTable } from "@/components/recruiting/applicant-table";
import { Button } from "@/components/ui/button";
import { getApplicants } from "@/lib/api";
import type { Applicant, ApplicantStatus } from "@/types";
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
  const [applicants, setApplicants] = useState<Applicant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ApplicantStatus | "all">(
    "all"
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getApplicants({
      limit: 50,
      status: statusFilter === "all" ? undefined : statusFilter,
    })
      .then((data) => {
        if (!signal.aborted) setApplicants(data);
      })
      .catch((err) => {
        if (!signal.aborted)
          setError(err instanceof Error ? err.message : "Failed to load");
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [statusFilter]);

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
            onClick={() => {
              if (filter.value !== statusFilter) {
                setLoading(true);
                setError(null);
                setStatusFilter(filter.value);
              }
            }}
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
      ) : (
        <ApplicantTable applicants={applicants} />
      )}
    </BlurFadeStack>
  );
}
