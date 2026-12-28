import type { CSSProperties, ReactNode } from "react";
import { ChevronLeft, ChevronRight, UserX, Wrench, type LucideIcon } from "lucide-react";
import type { Placement } from "@/components/dispatch/board-math";
import { blockAriaLabel, loadAriaLabel, statusMeta } from "@/components/dispatch/board-text";
import { cn } from "@/lib/utils";
import type { DispatchLoad, ScheduleBlock } from "@/types/dispatch";

export interface BlockPosition extends Placement {
  lane: number;
  laneCount: number;
}

const stripes = (rgb: string) =>
  `repeating-linear-gradient(135deg, rgb(${rgb} / .18) 0 6px, transparent 6px 12px)`;

function BlockButton({
  itemId,
  label,
  position,
  icon: Icon,
  className,
  style,
  onClick,
  children,
}: {
  itemId: string;
  label: string;
  position: BlockPosition;
  icon: LucideIcon;
  className: string;
  style?: CSSProperties;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-item-id={itemId}
      aria-label={label}
      title={label}
      onClick={onClick}
      style={{
        gridColumn: `${2 + position.colStart} / ${2 + position.colEnd}`,
        gridRow: position.lane + 2, // Row 1 is the space above the lanes
        ...style,
      }}
      className={cn(
        // The scroll margins keep a focused block out from under the pinned columns
        "@container relative z-10 mx-0.5 flex min-w-0 scroll-mr-2 scroll-ml-[var(--truck-w)] items-center rounded-md px-1.5 text-left text-xs outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 lg:scroll-mr-[var(--money-w)]",
        position.clippedStart && "rounded-l-none",
        position.clippedEnd && "rounded-r-none",
        className
      )}
    >
      {position.clippedStart ? <ChevronLeft aria-hidden className="size-3 shrink-0" /> : null}
      <Icon aria-hidden className="size-3.5 shrink-0" />
      <span className="ml-1 hidden min-w-0 flex-1 truncate @min-[48px]:inline">{children}</span>
      {position.clippedEnd ? <ChevronRight aria-hidden className="ml-auto size-3 shrink-0" /> : null}
    </button>
  );
}

export function LoadBlock({
  load,
  position,
  rowDriverId,
  boardTz,
  onOpen,
}: {
  load: DispatchLoad;
  position: BlockPosition;
  rowDriverId: string | null;
  boardTz: string;
  onOpen: (load: DispatchLoad) => void;
}) {
  const status = statusMeta(load.status);
  return (
    <BlockButton
      itemId={load.id}
      label={loadAriaLabel(load, position, rowDriverId, boardTz)}
      position={position}
      icon={status.icon}
      className={cn("border-l-[3px]", status.className)}
      onClick={() => onOpen(load)}
    >
      {load.load_number ?? "No #"} · {status.label}
      {load.pickup.tz_assumed || load.delivery.tz_assumed ? (
        <span aria-hidden className="ml-1 inline-block size-1.5 rounded-full bg-amber-500 align-middle" />
      ) : null}
    </BlockButton>
  );
}

export function TimeBlock({
  block,
  position,
  subject,
  onOpen,
}: {
  block: ScheduleBlock;
  position: BlockPosition;
  /** The driver's name for time off, the unit number for shop time. */
  subject: string;
  onOpen: (block: ScheduleBlock) => void;
}) {
  const shop = block.kind === "shop";
  return (
    <BlockButton
      itemId={block.id}
      label={blockAriaLabel(block, position, subject)}
      position={position}
      icon={shop ? Wrench : UserX}
      className={cn(
        "border border-dashed",
        shop ? "border-slate-400 text-slate-800" : "border-amber-400 text-amber-900"
      )}
      style={{ backgroundImage: stripes(shop ? "100 116 139" : "245 158 11") }}
      onClick={() => onOpen(block)}
    >
      {shop ? "Shop" : `Off · ${subject.split(" ")[0]}`}
    </BlockButton>
  );
}
