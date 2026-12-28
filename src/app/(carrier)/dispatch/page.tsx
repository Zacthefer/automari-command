import { Suspense } from "react";
import { DispatchView } from "@/components/dispatch/dispatch-view";
import { PageSkeleton } from "@/components/layout/page-skeleton";

export default function DispatchPage() {
  // DispatchView reads the URL, which needs a boundary for the page to be prerendered
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DispatchView />
    </Suspense>
  );
}
