import React from "react";
import { calculateBalances } from "@fairtab/domain";
import type { ExpenseDocument, SettlementDocument } from "@fairtab/domain";
import type { GroupMemberDocument } from "../groups/memberSchema";
import { Scale } from "lucide-react";
import { useMemberNameResolver } from "../../hooks/useMemberNameResolver";

interface BalanceProjectionCardProps {
  expenses: ExpenseDocument[];
  settlements: SettlementDocument[];
  members: GroupMemberDocument[];
  baseCurrency: string;
  onSelectMember?: (member: GroupMemberDocument) => void;
}

export const BalanceProjectionCard: React.FC<BalanceProjectionCardProps> = ({
  expenses,
  settlements,
  members,
  baseCurrency,
  onSelectMember,
}) => {
  const { resolveName } = useMemberNameResolver(members);
  const activeExpenses = expenses.filter((e) => e.status !== "voided");
  const memberIds = members.map((m) => m.id);
  const calculatedBalances = calculateBalances(activeExpenses, settlements, memberIds);
  const balances = calculatedBalances.reduce((acc, b) => {
    acc[b.memberId] = b.netBaseMinor;
    return acc;
  }, {} as Record<string, number>);

  // Helper to format currency
  const formatCurrency = (minorAmount: number, currency: string) => {
    const amount = minorAmount / 100;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
    }).format(amount);
  };

  const sortedMembers = React.useMemo(() => {
    return [...members].sort((a, b) => {
      const balA = balances[a.id] || 0;
      const balB = balances[b.id] || 0;
      return balB - balA;
    });
  }, [members, balances]);

  return (
    <div className="glass-elevated border border-border-color/30 rounded-2xl p-6 text-left">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
          <Scale className="h-4 w-4 text-accent-cyan" />
          Balance Projection ({baseCurrency})
        </h3>
        {onSelectMember && (
          <span className="text-[10px] text-text-muted">Click a member for ledger</span>
        )}
      </div>

      <div className="flex flex-col gap-3">
        {sortedMembers.map((member) => {
          const balance = balances[member.id] || 0;
          const isPositive = balance > 0;
          const isNegative = balance < 0;

          return (
            <div
              key={member.id}
              onClick={() => onSelectMember?.(member)}
              className={`flex items-center justify-between p-3 bg-surface-secondary border border-border-color/30 rounded-xl transition-all ${
                onSelectMember
                  ? "cursor-pointer hover:bg-surface-hover hover:border-border-color"
                  : ""
              }`}
              title={onSelectMember ? `View ${resolveName(member)}'s ledger & debts` : undefined}
            >
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-text-primary flex items-center gap-1.5">
                  {resolveName(member)}
                  {member.kind === "placeholder" && (
                    <span className="text-[9px] font-semibold bg-accent-indigo/15 border border-accent-indigo/30 px-1 py-0.2 rounded text-accent-indigo">
                      Offline
                    </span>
                  )}
                </span>
                <span className="text-[10px] text-text-muted capitalize">
                  {member.kind === "placeholder" ? "Offline Placeholder" : member.role}
                </span>
              </div>

              <div className="text-right">
                <span
                  className={`text-sm font-bold ${
                    isPositive
                      ? "text-success"
                      : isNegative
                        ? "text-danger"
                        : "text-text-muted"
                  }`}
                >
                  {isPositive ? "+" : ""}
                  {formatCurrency(balance, baseCurrency)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
export default BalanceProjectionCard;

