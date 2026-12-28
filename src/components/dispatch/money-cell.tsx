import { daysText, formatDollars, profitReasonText } from "@/components/dispatch/board-text";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { TruckMoney } from "@/types/dispatch";

export function MoneyCell({ money }: { money: TruckMoney }) {
  const days = daysText(money);
  const reason = money.est_profit === null ? profitReasonText(money) : null;
  return (
    <div
      data-slot="money-cell"
      className="z-20 flex flex-col justify-center gap-0.5 border-l bg-card px-3 py-2 text-xs tabular-nums lg:sticky lg:right-0"
      style={{ gridColumn: "-2 / -1", gridRow: "1 / -1" }}
    >
      <p className="flex justify-between gap-2">
        <span className="text-muted-foreground">Revenue</span>
        <span className="font-medium">{formatDollars(money.revenue)}</span>
      </p>
      {money.revenue_missing > 0 ? (
        <p className="text-amber-800">
          {money.revenue_missing === 1 ? "1 load" : `${money.revenue_missing} loads`} without a rate con
        </p>
      ) : null}
      <p className="flex justify-between gap-2">
        <span className="text-muted-foreground">Est. profit</span>
        {reason ? (
          <Tooltip>
            <TooltipTrigger
              aria-label={`Est. profit unknown. ${reason}`}
              className="rounded px-1 font-medium underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              —
            </TooltipTrigger>
            <TooltipContent>{reason}</TooltipContent>
          </Tooltip>
        ) : (
          <span className={money.est_profit! < 0 ? "font-medium text-destructive" : "font-medium"}>
            {formatDollars(money.est_profit)}
          </span>
        )}
      </p>
      {/* Tooltips don't open on touch */}
      {reason ? <p className="text-muted-foreground sm:hidden">{reason}</p> : null}
      <p className="text-muted-foreground">
        <span aria-hidden>{days.short}</span>
        <span className="sr-only">{days.spoken}</span>
      </p>
      {money.repair_spend > 0 ? (
        <p className="text-muted-foreground">{formatDollars(money.repair_spend)} repairs</p>
      ) : null}
    </div>
  );
}
