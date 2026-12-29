"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, getBolImageUrl } from "@/lib/api";

/**
 * The stored BOL photo, opened with a short-lived signed link. Give it `key={bolId}`: what it
 * shows belongs to one BOL.
 */
export function BolPhoto({ bolId }: { bolId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [problem, setProblem] = useState<"missing" | "failed" | null>(null);
  // Bumped to ask for a new link
  const [attempt, setAttempt] = useState(0);
  // A link can expire before the photo is fetched, so one new link is asked for without being told to
  const replaced = useRef(false);

  useEffect(() => {
    let current = true;
    getBolImageUrl(bolId).then(
      (link) => {
        if (current) setUrl(link);
      },
      (err) => {
        if (current) setProblem(err instanceof ApiError && err.status === 404 ? "missing" : "failed");
      }
    );
    return () => {
      current = false;
    };
  }, [bolId, attempt]);

  function handleImageError() {
    setUrl(null);
    setLoaded(false);
    if (replaced.current) {
      setProblem("failed");
    } else {
      replaced.current = true;
      setAttempt((n) => n + 1);
    }
  }

  function retry() {
    replaced.current = false;
    setProblem(null);
    setAttempt((n) => n + 1);
  }

  if (problem === "missing") {
    return <p className="text-sm text-subtle-foreground italic">No image stored for this BOL.</p>;
  }

  if (problem === "failed") {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-6">
        <p className="text-sm text-subtle-foreground">{"Couldn't show the BOL photo."}</p>
        <Button variant="outline" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <>
      {!loaded && (
        <div role="status" className="space-y-2">
          <Skeleton className="h-64 w-full" />
          <p className="text-center text-sm text-subtle-foreground">Loading the BOL photo…</p>
        </div>
      )}
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt="Bill of Lading"
          hidden={!loaded}
          className="max-h-[500px] w-auto mx-auto rounded"
          onLoad={() => {
            replaced.current = false;
            setLoaded(true);
          }}
          onError={handleImageError}
        />
      )}
    </>
  );
}
