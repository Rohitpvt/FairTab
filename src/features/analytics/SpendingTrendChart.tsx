import React from "react";
import { GlassPanel } from "../../components/ui/GlassPanel";
import { BarChart } from "lucide-react";
import type { MonthlyComparison } from "@fairtab/domain";

interface SpendingTrendChartProps {
  trend: MonthlyComparison[];
  formatAmount: (minor: number) => string;
}

export const SpendingTrendChart: React.FC<SpendingTrendChartProps> = ({
  trend,
  formatAmount,
}) => {
  const maxVal = Math.max(...trend.map((t) => t.totalMinor), 0);

  const getMonthName = (monthStr: string) => {
    // monthStr: YYYY-MM
    const parts = monthStr.split("-");
    if (parts.length !== 2) return monthStr;
    const date = new Date(Date.UTC(parseInt(parts[0]), parseInt(parts[1]) - 1, 1));
    return date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <BarChart className="h-[18px] w-[18px] text-text-muted" strokeWidth={1.5} />
        <h3 className="text-sm font-medium text-text-secondary">
          Monthly Trend
        </h3>
      </div>

      <GlassPanel variant="standard" className="flex flex-col gap-4 h-full justify-between">
        <div className="flex items-center justify-between text-xs text-text-muted">
          <span>Monthly spending</span>
          <span className="font-mono">Base currency</span>
        </div>

        {/* Bar chart grid visualization */}
        <div className="flex items-end justify-between h-[180px] pt-6 px-2 border-b border-border-color" aria-label="Monthly trend chart">
          {trend.map((bar, idx) => {
            const pct = maxVal > 0 ? (bar.totalMinor / maxVal) * 100 : 0;
            const barHeight = `${Math.max(pct, 5)}%`;
            const monthLabel = getMonthName(bar.month);
            const isLatest = idx === trend.length - 1;
            return (
              <div key={idx} className="flex flex-col items-center gap-2 w-12 group">
                <div className="w-full flex justify-center text-[11px] text-text-muted font-mono financial-number mb-1 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  {formatAmount(bar.totalMinor)}
                </div>
                <div
                  style={{ height: barHeight }}
                  className={`w-full rounded-t transition-colors duration-150 cursor-pointer ${
                    isLatest
                      ? "bg-accent-gold hover:bg-accent-gold-hover"
                      : "bg-surface-hover hover:bg-text-muted/40"
                  }`}
                  title={`${bar.month}: ${formatAmount(bar.totalMinor)}`}
                />
                <span className={`text-[11px] font-mono mt-1 ${isLatest ? "text-text-primary font-medium" : "text-text-muted"}`}>
                  {monthLabel}
                </span>
              </div>
            );
          })}
          {trend.length === 0 && (
            <div className="w-full h-full flex items-center justify-center text-xs text-text-muted">
              No historical data available.
            </div>
          )}
        </div>

        {/* Screen-reader accessible data description table */}
        <table className="sr-only">
          <caption>Monthly spending trend table</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Amount Spent</th>
            </tr>
          </thead>
          <tbody>
            {trend.map((bar, idx) => (
              <tr key={idx}>
                <td>{bar.month}</td>
                <td>{formatAmount(bar.totalMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </GlassPanel>
    </div>
  );
};
