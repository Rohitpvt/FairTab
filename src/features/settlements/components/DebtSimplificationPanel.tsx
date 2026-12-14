import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Scale, ArrowRight, Info, HelpCircle, Clock } from "lucide-react";
import { GlassPanel } from "../../../components/ui/GlassPanel";
import { Button } from "../../../components/ui/Button";
import { formatCurrency } from "../../../utils/format";
import {
  calculateBalances,
  simplifyMinimumTransactions,
  simplifyPreserveRelationships,
} from "@fairtab/domain";
import type { ExpenseDocument, SettlementDocument } from "@fairtab/domain";
import type { GroupMemberDocument } from "../../groups/memberSchema";
import { useMemberNameResolver } from "../../../hooks/useMemberNameResolver";
import { groupService } from "../../../infrastructure/firebase/groupService";
import { toast } from "sonner";

interface DebtSimplificationPanelProps {
  groupId: string;
  expenses: ExpenseDocument[];
  settlements: SettlementDocument[];
  members: GroupMemberDocument[];
  baseCurrency: string;
  settlementStrategy?: "minimum_transactions" | "preserve_relationships";
  canManageSettings?: boolean;
}

export const DebtSimplificationPanel: React.FC<DebtSimplificationPanelProps> = ({
  groupId,
  expenses,
  settlements,
  members,
  baseCurrency,
  settlementStrategy = "preserve_relationships",
  canManageSettings = false,
}) => {
  const navigate = useNavigate();
  const { resolveName } = useMemberNameResolver(members);
  const [userSelectedStrategy, setUserSelectedStrategy] = useState<"min_tx" | "preserve_rel" | null>(null);
  const [showExplanation, setShowExplanation] = useState(false);

  const strategy = userSelectedStrategy ?? (settlementStrategy === "minimum_transactions" ? "min_tx" : "preserve_rel");

  const allMemberIds = Array.from(
    new Set([
      ...members.map((m) => m.id),
      ...expenses.flatMap((e) => [...e.payers.map((p) => p.memberId), ...e.splits.map((s) => s.memberId)]),
      ...settlements.flatMap((s) => [s.payerId, s.receiverId]),
    ])
  );

  // 1. Calculate base balances
  const balances = calculateBalances(expenses, settlements, allMemberIds);

  // 2. Run recommendations based on chosen strategy
  const rawRecommendations =
    strategy === "min_tx"
      ? simplifyMinimumTransactions(balances)
      : simplifyPreserveRelationships(expenses, settlements, allMemberIds);

  const recommendations = [...rawRecommendations].sort((a, b) => b.amountMinor - a.amountMinor);

  const pendingByPair = settlements.reduce<Record<string, number>>((acc, s) => {
    if (s.status !== "pending_approval") return acc;
    const key = `${s.payerId}__${s.receiverId}`;
    acc[key] = (acc[key] || 0) + s.baseAmountMinor;
    return acc;
  }, {});

  const getMemberName = (id?: string) => {
    if (!id) return "Member";
    const m = members.find((member) => member.id === id);
    if (!m) return id;
    const isFormer = m.status === "removed" || m.status === "left";
    return resolveName(m) + (m.kind === "placeholder" ? " (Placeholder)" : isFormer ? " (Former)" : "");
  };

  const getMemberInitials = (id?: string) => {
    const name = (getMemberName(id) || "M").trim();
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "M";
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "M";
  };

  const handleStrategyChange = async (newStrategy: "min_tx" | "preserve_rel") => {
    setUserSelectedStrategy(newStrategy);
    if (canManageSettings) {
      try {
        const mapped = newStrategy === "min_tx" ? "minimum_transactions" : "preserve_relationships";
        await groupService.updateGroup(groupId, { settlementStrategy: mapped }, 0);
        toast.success(
          newStrategy === "preserve_rel"
            ? "Switched to Preserve Relationships (shows direct debts)"
            : "Switched to Minimize Transfers (fewest total payments)"
        );
      } catch (err) {
        console.warn("Could not save settlement strategy setting:", err);
      }
    }
  };

  return (
    <GlassPanel variant="standard" className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border-color pb-3">
        <div className="flex items-center gap-2">
          <Scale className="h-[18px] w-[18px] text-accent-gold" strokeWidth={1.5} />
          <div>
            <h3 className="text-sm font-medium text-text-primary">
              Debt Optimization Plan
            </h3>
            <p className="text-xs text-text-muted mt-0.5">
              Choose a strategy to view suggested repayment transfers
            </p>
          </div>
        </div>

        {/* Strategy Selector Toggles */}
        <div className="flex w-full sm:w-auto bg-surface-primary p-1 rounded-xl border border-border-color/30 shrink-0 gap-1">
          <button
            type="button"
            onClick={() => handleStrategyChange("min_tx")}
            className={`flex-1 sm:flex-initial px-3 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer text-center min-h-[36px] ${
              strategy === "min_tx"
                ? "bg-accent-cyan/15 text-accent-cyan shadow-sm border border-accent-cyan/20"
                : "text-text-secondary hover:text-text-primary hover:bg-surface-hover"
            }`}
          >
            Minimize Transfers
          </button>
          <button
            type="button"
            onClick={() => handleStrategyChange("preserve_rel")}
            className={`flex-1 sm:flex-initial px-3 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer text-center min-h-[36px] ${
              strategy === "preserve_rel"
                ? "bg-accent-indigo/15 text-accent-indigo shadow-sm border border-accent-indigo/20"
                : "text-text-secondary hover:text-text-primary hover:bg-surface-hover"
            }`}
          >
            Preserve Relationships
          </button>
        </div>
      </div>

      {/* Explanation Banner */}
      <div className="rounded-lg bg-surface-secondary border border-border-color/30 p-3 text-xs flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold text-text-secondary">
            <Info className="h-3.5 w-3.5 text-accent-cyan" />
            <span>
              {strategy === "min_tx" ? "Deterministic debt simplification" : "Pairwise Netting Strategy"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowExplanation(!showExplanation)}
            className="text-[10px] text-accent-cyan hover:underline flex items-center gap-0.5"
          >
            <HelpCircle className="h-3 w-3" />
            {showExplanation ? "Hide Details" : "Learn More"}
          </button>
        </div>

        {showExplanation && (
          <p className="text-text-muted leading-relaxed mt-1 text-[11px]">
            {strategy === "min_tx"
              ? "This strategy utilizes a deterministic greedy matcher (matching largest debtors with largest creditors) to simplify debt networks and minimize the total number of transactions. Note: While highly effective, a greedy heuristic is not mathematically guaranteed to find the absolute global minimum in all edge cases, but behaves deterministically."
              : "This strategy defines pairwise obligations directly from expense split data before aggregating them. Settlements reduce the corresponding payer → receiver obligation. This preserves the direct transactional relationships between members and never creates artificial or indirect self-transfers."}
          </p>
        )}
      </div>

      {/* Suggestions List */}
      <div className="flex flex-col gap-3">
        {recommendations.length === 0 ? (
          <div className="p-6 rounded-lg bg-surface-secondary border border-border-color/30 flex flex-col items-center justify-center text-center">
            <div className="h-9 w-9 rounded-full bg-success/15 text-success flex items-center justify-center font-bold text-sm mb-2">
              ✓
            </div>
            <p className="text-xs font-semibold text-text-primary">All Settled Up!</p>
            <p className="text-[10px] text-text-muted mt-0.5">
              There are no outstanding debts or recommendations.
            </p>
          </div>
        ) : (
          recommendations.map((rec, index) => {
            const pendingPairMinor = pendingByPair[`${rec.fromMemberId}__${rec.toMemberId}`] || 0;
            return (
            <div
              key={index}
              className="p-4 rounded-lg bg-surface-secondary border border-border-color/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-hover transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-danger/10 text-danger flex items-center justify-center font-bold text-xs">
                    {getMemberInitials(rec.fromMemberId)}
                  </div>
                  <ArrowRight className="h-3 w-3 text-text-muted" />
                  <div className="h-8 w-8 rounded-full bg-success/10 text-success flex items-center justify-center font-bold text-xs">
                    {getMemberInitials(rec.toMemberId)}
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-text-primary truncate">
                    {getMemberName(rec.fromMemberId)} pays {getMemberName(rec.toMemberId)}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <p className="text-[10px] text-text-muted">
                      Recommended settlement under {strategy === "min_tx" ? "Deterministic debt simplification" : "Pairwise Netting"}
                    </p>
                    {pendingPairMinor > 0 && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-warning/10 text-warning border border-warning/20 text-[10px] font-medium">
                        <Clock className="h-2.5 w-2.5" />
                        {formatCurrency(pendingPairMinor, baseCurrency)} pending confirmation
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 justify-between sm:justify-end">
                <span className="font-bold text-text-primary financial-number text-sm">
                  {formatCurrency(rec.amountMinor, baseCurrency)}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  className="text-xs py-1"
                  onClick={() =>
                    navigate(
                      `/groups/${groupId}/settlements/new?from=${rec.fromMemberId}&to=${rec.toMemberId}&amount=${(
                        rec.amountMinor / 100
                      ).toFixed(2)}`
                    )
                  }
                >
                  Settle
                </Button>
              </div>
            </div>
            );
          })
        )}
      </div>
    </GlassPanel>
  );
};
