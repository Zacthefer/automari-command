"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CalendarRange, Info } from "lucide-react";
import { AssignSheet } from "@/components/dispatch/assign-sheet";
import { parseViewParams, rangeFor, shiftAnchor, zoomSwitchAnchor, type BoardView } from "@/components/dispatch/board-math";
import { NO_TENANT_TEXT, rangeLabel } from "@/components/dispatch/board-text";
import { BoardToolbar } from "@/components/dispatch/board-toolbar";
import { BlockSheet } from "@/components/dispatch/block-sheet";
import { DispatchBoard } from "@/components/dispatch/dispatch-board";
import { ScheduleSheet } from "@/components/dispatch/schedule-sheet";
import { SidePanel } from "@/components/dispatch/side-panel";
import { EmptyState } from "@/components/layout/empty-state";
import { ErrorBanner } from "@/components/layout/error-banner";
import { PageHeader } from "@/components/layout/page-header";
import { PageSkeleton } from "@/components/layout/page-skeleton";
import { BlurFadeStack } from "@/components/ui/blur-fade";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { DispatchApiError, getBoard } from "@/lib/api-dispatch";
import type { DispatchBoard as Board, DispatchLoad, ScheduleBlock } from "@/types/dispatch";

type SettledView = BoardView & { anchor: string };
/** `today`: go to the carrier's current day, whatever day it was when the page loaded. */
type WantedView = BoardView & { today?: boolean };
interface Shown {
  board: Board;
  view: SettledView;
}

type SheetContentKind =
  | { type: "assign"; load: DispatchLoad }
  | { type: "schedule"; load: DispatchLoad }
  | { type: "block"; block: ScheduleBlock | null };
/** `key` starts each opening with a fresh form. */
type OpenSheet = SheetContentKind & { key: number };

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

async function fetchView({ zoom, anchor, today }: WantedView, signal: AbortSignal): Promise<Shown> {
  if (anchor) {
    const board = await getBoard(rangeFor(zoom, anchor), { signal });
    // The page was left open past midnight: the "today" we asked for has gone by
    if (today && board.today !== anchor) {
      const view = { zoom, anchor: board.today };
      return { board: await getBoard(rangeFor(zoom, board.today), { signal }), view };
    }
    return { board, view: { zoom, anchor } };
  }
  // Only the server knows what day it is for this carrier
  const week = await getBoard(undefined, { signal });
  const view = { zoom, anchor: week.today };
  return { board: zoom === "week" ? week : await getBoard(rangeFor(zoom, week.today), { signal }), view };
}

function writeUrl({ zoom, anchor }: SettledView) {
  window.history.replaceState(null, "", `/dispatch?zoom=${zoom}&date=${anchor}`);
}

export function DispatchView() {
  const params = useSearchParams();
  const [firstView] = useState(() => parseViewParams(params));
  const [shown, setShown] = useState<Shown | null>(null);
  /** The view being fetched, while it differs from the one on screen. */
  const [target, setTarget] = useState<SettledView | null>(null);
  const [updating, setUpdating] = useState(true);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const inFlight = useRef<AbortController | null>(null);
  const shownRef = useRef<Shown | null>(null);
  /** The last view asked for, on screen or still loading: what a refresh fetches again. */
  const wanted = useRef<WantedView>(firstView);
  const sheetKey = useRef(0);
  const openKey = useRef<number | null>(null);
  const refreshOnClose = useRef(false);
  /** The item a sheet was opened from: focus goes back to it. */
  const returnTo = useRef<string | null>(null);

  // Only the newest request may change the page; older ones are cancelled and ignored
  const load = useCallback((view: WantedView) => {
    wanted.current = view;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    const finish = () => {
      inFlight.current = null;
      setTarget(null);
      setUpdating(false);
    };
    fetchView(view, controller.signal).then(
      (next) => {
        if (inFlight.current !== controller) return;
        shownRef.current = next;
        wanted.current = next.view;
        setShown(next);
        setError(null);
        writeUrl(next.view);
        finish();
      },
      (err) => {
        if (inFlight.current !== controller || isAbort(err)) return;
        const previous = shownRef.current;
        if (previous) {
          wanted.current = previous.view;
          writeUrl(previous.view);
        }
        const forbidden = err instanceof DispatchApiError && err.status === 403;
        setError({
          message: forbidden
            ? NO_TENANT_TEXT
            : previous
              ? "Couldn't refresh the board. Showing what was loaded before."
              : "Couldn't load the dispatch board. Check your connection and try again.",
          retry: !forbidden,
        });
        finish();
      }
    );
  }, []);

  useEffect(() => {
    load(firstView);
    return () => {
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [load, firstView]);

  const refresh = useCallback(() => {
    setUpdating(true);
    load(wanted.current);
  }, [load]);

  function goTo(view: SettledView & { today?: boolean }) {
    setAnnouncement("");
    setTarget(view);
    setUpdating(true);
    writeUrl(view);
    load(view);
  }

  // Fresh numbers when the dispatcher comes back to the tab, but never under an open form
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || inFlight.current) return;
      if (openKey.current !== null) refreshOnClose.current = true;
      else refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const findReturn = () =>
    (returnTo.current && document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(returnTo.current)}"]`)) ||
    document.querySelector<HTMLElement>('[data-slot="board-frame"]');

  // A saved load can move to another row, which drops the focus that was on it
  useEffect(() => {
    if (returnTo.current && openKey.current === null && document.activeElement === document.body) findReturn()?.focus();
  }, [shown]);

  function openSheet(content: SheetContentKind, itemId: string | null) {
    const key = ++sheetKey.current;
    openKey.current = key;
    returnTo.current = itemId;
    setSaveError(null);
    setSheet({ ...content, key });
    setSheetOpen(true);
  }

  function closeSheet() {
    openKey.current = null;
    setSheetOpen(false);
    if (refreshOnClose.current) {
      refreshOnClose.current = false;
      refresh();
    }
  }

  const openLoad = (item: DispatchLoad) => openSheet({ type: "assign", load: item }, item.id);
  const fixDates = (item: DispatchLoad) => openSheet({ type: "schedule", load: item }, item.id);
  const openBlock = (item: ScheduleBlock) => openSheet({ type: "block", block: item }, item.id);

  if (!shown && !error) return <PageSkeleton />;

  if (!shown) {
    return (
      <BlurFadeStack className="space-y-6">
        <PageHeader title="Dispatch" />
        <ErrorBanner
          message={error!.message}
          onRetry={
            error!.retry
              ? () => {
                  setError(null);
                  refresh();
                }
              : undefined
          }
        />
      </BlurFadeStack>
    );
  }

  const { board } = shown;
  const view = target ?? shown.view;

  // The sheet may have been closed, or another one opened, before the answer came
  function saved(key: number, message: string) {
    const stillOpen = openKey.current === key;
    setAnnouncement(message);
    if (stillOpen) {
      refreshOnClose.current = false;
      closeSheet();
    }
    refresh();
    return stillOpen;
  }
  function failed(key: number, message: string) {
    if (openKey.current !== key) setSaveError(`Not saved. ${message}`);
  }

  return (
    <>
      <BlurFadeStack className="space-y-6">
        <PageHeader
          title="Dispatch"
          description="Plan each truck's days: loads, time off and shop time, and what each truck earns."
          action={
            <Button data-item-id="add-block" onClick={() => openSheet({ type: "block", block: null }, "add-block")}>
              Add time off or shop
            </Button>
          }
        />
        {error ? <ErrorBanner message={error.message} onRetry={error.retry ? refresh : undefined} /> : null}
        {saveError ? <ErrorBanner message={saveError} /> : null}
        {board.timezone_assumed ? (
          <p className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertTriangle aria-hidden className="size-4 shrink-0" />
            Showing Eastern time. Ask Automari to set your time zone.
          </p>
        ) : null}
        {board.trucks_truncated ? (
          <p className="flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm">
            <Info aria-hidden className="size-4 shrink-0" />
            Showing the first 500 trucks.
          </p>
        ) : null}
        <BoardToolbar
          zoom={view.zoom}
          anchor={view.anchor}
          label={`${rangeLabel(view.zoom, target ? rangeFor(view.zoom, view.anchor) : board.range)}${
            view.zoom === "day" && view.anchor === board.today ? " · Today" : ""
          }`}
          status={updating ? "Updating…" : announcement}
          onZoom={(zoom) => {
            if (zoom !== view.zoom) goTo({ zoom, anchor: zoomSwitchAnchor(rangeFor(view.zoom, view.anchor), board.today) });
          }}
          onShift={(direction) => goTo({ zoom: view.zoom, anchor: shiftAnchor(view.zoom, view.anchor, direction) })}
          onToday={() => goTo({ zoom: view.zoom, anchor: board.today, today: true })}
        />
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
          {board.trucks.length === 0 ? (
            <EmptyState
              icon={CalendarRange}
              title="No trucks yet"
              description="Add your trucks in Cost Per Mile, or connect your ELD, and they show up here as rows."
              actionLabel="Add trucks"
              actionHref="/cost-per-mile/trucks"
            />
          ) : (
            <DispatchBoard
              board={board}
              zoom={shown.view.zoom}
              busy={updating}
              onOpenLoad={openLoad}
              onOpenBlock={openBlock}
            />
          )}
          <SidePanel board={board} onOpenLoad={openLoad} onFixDates={fixDates} onOpenBlock={openBlock} />
        </div>
      </BlurFadeStack>

      <Sheet
        open={sheetOpen}
        onOpenChange={(open) => {
          if (!open) closeSheet();
        }}
      >
        <SheetContent
          className="motion-reduce:transition-none data-[side=right]:w-full data-[side=right]:sm:max-w-md"
          // The board stays readable, so the dispatcher can see which trucks are free
          overlayClassName="motion-reduce:transition-none supports-backdrop-filter:backdrop-blur-none"
          finalFocus={() => findReturn() ?? true}
        >
          {sheet?.type === "assign" ? (
            <AssignSheet
              key={sheet.key}
              load={sheet.load}
              board={board}
              onFixDates={fixDates}
              onSaved={(message) => saved(sheet.key, message)}
              onFailed={(message) => failed(sheet.key, message)}
            />
          ) : null}
          {sheet?.type === "block" ? (
            <BlockSheet
              key={sheet.key}
              block={sheet.block}
              board={board}
              onSaved={(message) => saved(sheet.key, message)}
              onFailed={(message) => failed(sheet.key, message)}
            />
          ) : null}
          {sheet?.type === "schedule" ? (
            <ScheduleSheet
              key={sheet.key}
              load={sheet.load}
              boardTz={board.timezone}
              onCancel={closeSheet}
              onSaved={(message, updated) => {
                const stillOpen = saved(sheet.key, message);
                // Dates are in, so the next step is a truck
                if (stillOpen && updated.schedule_status === "ok" && updated.truck_id === null) openLoad(updated);
              }}
              onFailed={(message) => failed(sheet.key, message)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
