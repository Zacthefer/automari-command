import {
  getAdminStats,
  getApplicants,
  getBols,
  getComplianceDocuments,
  getDashboardStats,
  getInvoices,
  getLoads,
} from "@/lib/api";
import { getCpmSummary, getFleetOverview } from "@/lib/api-cpm";
import { loadPageData, type PageSource } from "@/lib/page-cache";
import type { AdminStats, Applicant, ApplicantStatus, BOL, ComplianceDocument, DashboardStats, Invoice, LoadSummary } from "@/types";
import type { CpmSummaryResponse, FleetOverview } from "@/types/cost-per-mile";

// What each menu page fetches, shared by the page and by the early fetch on hover.
// Money (/payments) is left out on purpose: it always waits for fresh numbers.

export const carrierStats: PageSource<DashboardStats> = { key: "dashboard:carrier", fetch: () => getDashboardStats() };
export const adminStats: PageSource<AdminStats> = { key: "dashboard:admin", fetch: () => getAdminStats() };
export const recentBols: PageSource<BOL[]> = { key: "dashboard:bols", fetch: () => getBols({ limit: 5 }) };
export const bolList: PageSource<BOL[]> = { key: "bols", fetch: () => getBols({ limit: 50 }) };
export const invoiceList: PageSource<Invoice[]> = { key: "invoices", fetch: () => getInvoices({ limit: 50 }) };
export const complianceList: PageSource<ComplianceDocument[]> = {
  key: "compliance",
  fetch: () => getComplianceDocuments({ limit: 50 }),
};
export const costPerMile: PageSource<{ overview: FleetOverview; truckSummary: CpmSummaryResponse }> = {
  key: "cost-per-mile",
  fetch: async () => {
    const [overview, truckSummary] = await Promise.all([getFleetOverview(), getCpmSummary({ group_by: "truck" })]);
    return { overview, truckSummary };
  },
};

export function loadList(status: string): PageSource<LoadSummary[]> {
  return { key: `loads:${status}`, fetch: () => getLoads({ status: status || undefined, limit: 50 }) };
}

export function applicantList(status: ApplicantStatus | "all"): PageSource<Applicant[]> {
  return {
    key: `recruiting:${status}`,
    fetch: () => getApplicants({ limit: 50, status: status === "all" ? undefined : status }),
  };
}

function sourcesFor(href: string, isAdmin: boolean): PageSource<unknown>[] {
  switch (href) {
    case "/dashboard":
      return [recentBols, isAdmin ? adminStats : carrierStats];
    case "/loads":
      return [loadList("")];
    case "/bols":
      return [bolList];
    case "/compliance":
      return [complianceList];
    case "/recruiting":
      return [applicantList("all")];
    case "/invoices":
      return [invoiceList];
    case "/cost-per-mile":
      return [costPerMile];
    default:
      return [];
  }
}

/** Starts fetching a page before it's opened. Failures are ignored: the page asks again and reports them. */
export function warmPage(href: string, isAdmin: boolean): void {
  for (const source of sourcesFor(href, isAdmin)) loadPageData(source).catch(() => {});
}
