import React from "react";
import { ArrowUpRight, ArrowDownLeft, CheckCircle2 } from "lucide-react";
import { GlassPanel } from "./GlassPanel";
import { formatCurrency } from "../../utils/format";

export interface BalanceCardProps extends React.HTMLAttributes<HTMLDivElement> {
  amountMinor: number;
  currency?: string;
  label?: string;
}

export const BalanceCard: React.FC<BalanceCardProps> = ({
  amountMinor,
  currency = "INR",
  label,
  className = "",
  ...props
}) => {
  const isPositive = amountMinor > 0;
  const isNegative = amountMinor < 0;
  const isSettled = amountMinor === 0;

  // Set colors based on state
  let cardTitle = label || "Net Balance";
  let statusColor = "text-text-primary";
  let Icon = CheckCircle2;

  if (isPositive) {
    cardTitle = label || "You are owed";
    statusColor = "text-success";
    Icon = ArrowUpRight;
  } else if (isNegative) {
    cardTitle = label || "You owe";
    statusColor = "text-danger";
    Icon = ArrowDownLeft;
  } else if (isSettled) {
    cardTitle = label || "Settled Up";
    statusColor = "text-text-muted";
    Icon = CheckCircle2;
  }

  const absoluteAmount = Math.abs(amountMinor);

  return (
    <GlassPanel
      variant="standard"
      className={`relative overflow-hidden flex items-center justify-between p-5 rounded-xl ${className}`}
      {...props}
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-text-muted text-xs font-normal">
          {cardTitle}
        </span>
        <span className={`text-[28px] leading-none font-medium tracking-[-0.02em] ${statusColor} financial-number`}>
          {formatCurrency(isNegative ? absoluteAmount : amountMinor, currency)}
        </span>
      </div>
      <div className={`p-2.5 rounded-lg bg-surface-secondary border border-border-color ${statusColor}`}>
        <Icon className="h-[18px] w-[18px]" strokeWidth={1.5} aria-hidden="true" />
      </div>
    </GlassPanel>
  );
};
