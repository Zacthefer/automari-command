import { ChevronLeft, ChevronRight } from "lucide-react";
import { canShift } from "@/components/dispatch/board-math";
import { Button } from "@/components/ui/button";
import type { Zoom } from "@/types/dispatch";

const ZOOMS: [Zoom, string][] = [
  ["day", "Day"],
  ["week", "Week"],
  ["month", "Month"],
];

interface BoardToolbarProps {
  zoom: Zoom;
  anchor: string;
  label: string;
  /** "Updating…" or what was just saved; read out by screen readers. */
  status: string;
  onZoom: (zoom: Zoom) => void;
  onShift: (direction: 1 | -1) => void;
  onToday: () => void;
}

export function BoardToolbar({ zoom, anchor, label, status, onZoom, onShift, onToday }: BoardToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div role="group" aria-label="Zoom" className="flex gap-1">
        {ZOOMS.map(([value, name]) => (
          <button
            key={value}
            type="button"
            aria-pressed={zoom === value}
            onClick={() => onZoom(value)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
              zoom === value
                ? "bg-[var(--brand-cyan-dim)] text-[var(--brand-link)]"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Previous ${zoom}`}
          disabled={!canShift(zoom, anchor, -1)}
          onClick={() => onShift(-1)}
        >
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="sm" onClick={onToday}>
          Today
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Next ${zoom}`}
          disabled={!canShift(zoom, anchor, 1)}
          onClick={() => onShift(1)}
        >
          <ChevronRight />
        </Button>
        <span className="ml-1 text-sm font-medium">{label}</span>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {status}
      </p>
    </div>
  );
}
