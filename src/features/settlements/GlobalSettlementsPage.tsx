import React, { useEffect, useState, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ArrowLeftRight, ArrowUpRight, Scale, Clock } from "lucide-react";
import { PageContainer } from "../../components/layout/PageContainer";
import { GlassPanel } from "../../components/ui/GlassPanel";
import { Button } from "../../components/ui/Button";
import { Skeleton, BalanceCardSkeleton, ExpenseRowSkeleton } from "../../components/ui/Skeleton";
import { useAuth } from "../auth/AuthProvider";
import { groupService } from "../../infrastructure/firebase/groupService";
import { expenseService } from "../../infrastructure/firebase/expenseService";
import { settlementService } from "../../infrastructure/firebase/settlementService";
import {
  calculateBalances,
  calculatePendingSettlements,
  simplifyMinimumTransactions,
  simplifyPreserveRelationships,
} from "@fairtab/domain";
import type { UserGroupIndexDocument } from "../groups/userGroupIndexSchema";
import type { ExpenseDocument, SettlementDocument, SettlementStatus } from "@fairtab/domain";
import type { GroupMemberDocument } from "../groups/memberSchema";
import { resolveMemberName } from "../../hooks/useMemberNameResolver";
import { formatCurrency, formatTimestamp } from "../../utils/format";
import { getSettlementStatusMeta, isAutoApproveExpired } from "./settlementStatus";
import { fairtabApi } from "../../infrastructure/api/fairtabApi";

interface GroupData {
  groupId: string;
  groupName: string;
  baseCurrency: string;
  settlementStrategy?: "minimum_transactions" | "preserve_relationships";
  members: GroupMemberDocument[];
  expenses: ExpenseDocument[];
  settlements: SettlementDocument[];
}

export const GlobalSettlementsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const currentUid = user?.uid;

  const [isLoading, setIsLoading] = useState(true);
  const [groupsIndex, setGroupsIndex] = useState<UserGroupIndexDocument[]>([]);
  const [groupsData, setGroupsData] = useState<Record<string, GroupData>>({});

  // 1. Listen to user's active groups
  useEffect(() => {
    if (!currentUid) return;

    const unsubscribeGroups = groupService.watchUserGroups((userGroups) => {
      const active = userGroups.filter((g) => g.status === "active");
      setGroupsIndex(active);
      if (active.length === 0) {
        setIsLoading(false);
      }
    });

    return () => unsubscribeGroups();
  }, [currentUid]);

  // 2. Fetch data (members, expenses, settlements) for each active group dynamically
  useEffect(() => {
    if (groupsIndex.length === 0) return;

    const unsubscribes: (() => void)[] = [];
    groupsIndex.forEach((g) => {
      let members: GroupMemberDocument[] = [];
      let expenses: ExpenseDocument[] = [];
      let settlements: SettlementDocument[] = [];

      const updateGroupData = () => {
        setGroupsData((prev) => ({
          ...prev,
          [g.groupId]: {
            groupId: g.groupId,
            groupName: g.groupName,
            baseCurrency: prev[g.groupId]?.baseCurrency || "INR",
            settlementStrategy: prev[g.groupId]?.settlementStrategy || g.settlementStrategy || "preserve_relationships",
            members,
            expenses,
            settlements,
          },
        }));
      };

      const unsubGroup = groupService.watchGroup(g.groupId, (groupDoc) => {
        if (groupDoc) {
          setGroupsData((prev) => ({
            ...prev,
            [g.groupId]: {
              ...(prev[g.groupId] || {
                groupId: g.groupId,
                groupName: g.groupName,
                members: [],
                expenses: [],
                settlements: [],
              }),
              baseCurrency: groupDoc.baseCurrency,
              settlementStrategy: groupDoc.settlementStrategy,
            },
          }));
        }
      });
      unsubscribes.push(unsubGroup);

      const unsubMembers = groupService.watchMembers(g.groupId, (memberList) => {
        members = memberList.filter((m) => m.status === "active");
        updateGroupData();
      });
      unsubscribes.push(unsubMembers);

      const unsubExpenses = expenseService.watchExpenses(g.groupId, (expList) => {
        expenses = expList.filter((e) => e.status !== "voided");
        updateGroupData();
      });
      unsubscribes.push(unsubExpenses);

      const unsubSettlements = settlementService.watchSettlements(g.groupId, (setList) => {
        settlements = setList;
        updateGroupData();
      });
      unsubscribes.push(unsubSettlements);
    });

    // Assume loaded after short delay to aggregate initial streams
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 800);

    return () => {
      clearTimeout(timer);
      unsubscribes.forEach((unsub) => unsub());
    };
  }, [groupsIndex]);

  // 3. Compute balances, suggested actions, and summaries by currency
  const computedData = useMemo(() => {
    const currencySummary: Record<string, { owe: number; owed: number; pendingOwe: number }> = {};
    const globalSuggestedSettlements: {
      groupId: string;
      groupName: string;
      currency: string;
      fromMemberId: string;
      fromMemberName: string;
      toMemberId: string;
      toMemberName: string;
      amountMinor: number;
      pendingMinor: number;
    }[] = [];
    const recentSettlementsList: {
      id: string;
      groupId: string;
      groupName: string;
      payerId: string;
      payerName: string;
      receiverId: string;
      receiverName: string;
      amountMinor: number;
      currency: string;
      createdAt: { seconds: number } | null | undefined;
      status: SettlementStatus;
    }[] = [];

    const memberLookup = (groupId: string, memberId: string): string => {
      const g = groupsData[groupId];
      if (!g) return memberId;
      const m = g.members.find((member) => member.id === memberId);
      if (!m) return memberId;
      return resolveMemberName(m, currentUid, profile?.displayName);
    };

    Object.values(groupsData).forEach((g) => {
      const activeMemberIds = g.members.map((m) => m.id);
      const groupUserMember = g.members.find((m) => m.userId === currentUid || m.id === currentUid);
      const groupUserMemberId = groupUserMember?.id || currentUid;

      // Calculate net balances & pending settlements per member
      const balances = calculateBalances(g.expenses, g.settlements, activeMemberIds);
      const pendingMap = calculatePendingSettlements(g.settlements, activeMemberIds);

      // Compute suggested settlements using the group's strategy
      const simplifications =
        g.settlementStrategy === "minimum_transactions"
          ? simplifyMinimumTransactions(balances)
          : simplifyPreserveRelationships(g.expenses, g.settlements, activeMemberIds);

      // Add user debts and credits to overall currency summary
      if (groupUserMemberId) {
        const curr = g.baseCurrency;
        if (!currencySummary[curr]) {
          currencySummary[curr] = { owe: 0, owed: 0, pendingOwe: 0 };
        }
        simplifications.forEach((sim) => {
          if (sim.toMemberId === groupUserMemberId) {
            currencySummary[curr].owed += sim.amountMinor;
          } else if (sim.fromMemberId === groupUserMemberId) {
            currencySummary[curr].owe += sim.amountMinor;
          }
        });
        currencySummary[curr].pendingOwe += pendingMap[groupUserMemberId]?.outgoingMinor || 0;
      }

      const pendingByPair = g.settlements.reduce<Record<string, number>>((acc, s) => {
        if (s.status !== "pending_approval") return acc;
        const key = `${s.payerId}__${s.receiverId}`;
        acc[key] = (acc[key] || 0) + s.baseAmountMinor;
        return acc;
      }, {});

      simplifications.forEach((sim) => {
        // Only include suggested settlements directly involving the current authenticated user
        const involvesCurrentUser =
          groupUserMemberId && (sim.fromMemberId === groupUserMemberId || sim.toMemberId === groupUserMemberId);

        if (involvesCurrentUser) {
          globalSuggestedSettlements.push({
            groupId: g.groupId,
            groupName: g.groupName,
            currency: g.baseCurrency,
            fromMemberId: sim.fromMemberId,
            fromMemberName: memberLookup(g.groupId, sim.fromMemberId),
            toMemberId: sim.toMemberId,
            toMemberName: memberLookup(g.groupId, sim.toMemberId),
            amountMinor: sim.amountMinor,
            pendingMinor: pendingByPair[`${sim.fromMemberId}__${sim.toMemberId}`] || 0,
          });
        }
      });

      // Accumulate recent settlements
      g.settlements.forEach((set) => {
        const involvesUser =
          groupUserMemberId && (set.payerId === groupUserMemberId || set.receiverId === groupUserMemberId);

        if (involvesUser) {
          recentSettlementsList.push({
            id: set.id,
            groupId: g.groupId,
            groupName: g.groupName,
            payerId: set.payerId,
            payerName: memberLookup(g.groupId, set.payerId),
            receiverId: set.receiverId,
            receiverName: memberLookup(g.groupId, set.receiverId),
            amountMinor: set.amountMinor,
            currency: set.currency,
            createdAt: set.createdAt,
            status: set.status,
          });
        }
      });
    });

    // Sort global suggested settlements by amount descending
    globalSuggestedSettlements.sort((a, b) => b.amountMinor - a.amountMinor);

    // Sort recent settlements by date descending
    recentSettlementsList.sort((a, b) => {
      const tsA = a.createdAt?.seconds || 0;
      const tsB = b.createdAt?.seconds || 0;
      return tsB - tsA;
    });

    return {
      currencySummary,
      suggestedSettlements: globalSuggestedSettlements,
      recentSettlements: recentSettlementsList,
    };
  }, [groupsData, currentUid, profile]);

  useEffect(() => {
    if (!navigator.onLine) return;
    Object.values(groupsData).forEach((g) => {
      if (g.settlements.some((s) => isAutoApproveExpired(s))) {
        fairtabApi.settlements.autoApproveExpired({ groupId: g.groupId }).catch(() => {});
      }
    });
  }, [groupsData]);

  if (isLoading) {
    return (
      <PageContainer title="Global Settlements" description="Analyzing ledger balances...">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <BalanceCardSkeleton />
          <BalanceCardSkeleton />
        </div>
        <div className="flex flex-col gap-6">
          <div className="glass-standard border border-border-color/30 rounded-2xl p-5 flex flex-col gap-3">
            <Skeleton className="h-5 w-44" />
            <ExpenseRowSkeleton />
            <ExpenseRowSkeleton />
          </div>
          <div className="glass-standard border border-border-color/30 rounded-2xl p-5 flex flex-col gap-3">
            <Skeleton className="h-5 w-36" />
            <ExpenseRowSkeleton />
            <ExpenseRowSkeleton />
          </div>
        </div>
      </PageContainer>
    );
  }

  const { currencySummary, suggestedSettlements, recentSettlements } = computedData;
  const hasGroups = groupsIndex.length > 0;

  return (
    <PageContainer
      title="Global Settlements"
      description="Manage repayments and view debts across all your active groups."
    >
      {!hasGroups ? (
        <div className="text-center py-12 max-w-md mx-auto">
          <Scale className="h-12 w-12 text-text-muted mx-auto mb-4" />
          <h3 className="text-lg font-bold text-text-primary mb-2">No Active Groups Found</h3>
          <p className="text-sm text-text-muted mb-6">
            You must belong to at least one active group to track balances and suggested settlements.
          </p>
          <Button onClick={() => navigate("/groups")} variant="gradient" className="w-full">
            View My Groups
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {/* Summary Section */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* You Owe Card */}
            <div className="glass-elevated border border-border-color/30 rounded-2xl p-5 text-left">
              <h4 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-3">You Owe</h4>
              <div className="flex flex-col gap-2">
                {Object.keys(currencySummary).length === 0 ||
                Object.values(currencySummary).every((s) => s.owe === 0) ? (
                  <span className="text-xl font-bold text-text-muted">No debts</span>
                ) : (
                  Object.entries(currencySummary).map(([curr, sum]) =>
                    sum.owe > 0 ? (
                      <div key={curr} className="flex flex-col gap-0.5">
                        <div className="flex justify-between items-center">
                          <span className="text-2xl font-bold text-danger">
                            {formatCurrency(sum.owe, curr)}
                          </span>
                          <span className="text-xs text-text-muted font-semibold uppercase">{curr}</span>
                        </div>
                        {sum.pendingOwe > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-warning font-medium">
                            <Clock className="h-3 w-3 shrink-0" />
                            {formatCurrency(sum.pendingOwe, curr)} pending confirmation
                          </span>
                        )}
                      </div>
                    ) : null
                  )
                )}
              </div>
            </div>

            {/* You Are Owed Card */}
            <div className="glass-elevated border border-border-color/30 rounded-2xl p-5 text-left">
              <h4 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-3">You Are Owed</h4>
              <div className="flex flex-col gap-2">
                {Object.keys(currencySummary).length === 0 ||
                Object.values(currencySummary).every((s) => s.owed === 0) ? (
                  <span className="text-xl font-bold text-text-muted">Nobody owes you</span>
                ) : (
                  Object.entries(currencySummary).map(([curr, sum]) =>
                    sum.owed > 0 ? (
                      <div key={curr} className="flex justify-between items-center">
                        <span className="text-2xl font-bold text-success">
                          {formatCurrency(sum.owed, curr)}
                        </span>
                        <span className="text-xs text-text-muted font-semibold uppercase">{curr}</span>
                      </div>
                    ) : null
                  )
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Suggested Settlements Section */}
            <div className="lg:col-span-2 flex flex-col gap-4 text-left">
              <h3 className="text-sm font-bold text-text-primary uppercase tracking-wider">Suggested Settlements</h3>
              <div className="flex flex-col gap-3">
                {suggestedSettlements.length === 0 ? (
                  <div className="p-6 text-center bg-surface-secondary border border-border-color/30 rounded-2xl">
                    <p className="text-xs text-text-muted">All balances are completely settled up!</p>
                  </div>
                ) : (
                  suggestedSettlements.map((sim, index) => {
                    const isSender = groupsData[sim.groupId]?.members.find(m => m.id === sim.fromMemberId)?.userId === currentUid;
                    return (
                      <GlassPanel
                        key={`${sim.groupId}-${index}`}
                        variant="subtle"
                        className="p-4 flex items-center justify-between border border-border-color/30 rounded-2xl hover:border-border-color transition-all"
                      >
                        <div>
                          <span className="text-[10px] font-bold text-accent-cyan uppercase tracking-wider block mb-0.5">
                            {sim.groupName}
                          </span>
                          <div className="text-sm text-text-primary font-medium flex items-center gap-1.5">
                            <span>{sim.fromMemberName}</span>
                            <ArrowLeftRight className="h-3.5 w-3.5 text-text-muted" />
                            <span>{sim.toMemberName}</span>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap mt-1">
                            <span className="text-[10px] text-text-muted">
                              {isSender ? "You need to pay" : "You should receive"}
                            </span>
                            {sim.pendingMinor > 0 && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-warning/10 text-warning border border-warning/20 text-[10px] font-medium">
                                <Clock className="h-2.5 w-2.5" />
                                {formatCurrency(sim.pendingMinor, sim.currency)} pending confirmation
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="text-base font-bold text-text-primary">
                            {formatCurrency(sim.amountMinor, sim.currency)}
                          </span>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              navigate(
                                `/groups/${sim.groupId}/settlements/new?from=${sim.fromMemberId}&to=${sim.toMemberId}&amount=${sim.amountMinor / 100}`
                              )
                            }
                          >
                            Record
                          </Button>
                        </div>
                      </GlassPanel>
                    );
                  })
                )}
              </div>
            </div>

            {/* Recent Settlements History Section */}
            <div className="flex flex-col gap-4 text-left">
              <h3 className="text-sm font-bold text-text-primary uppercase tracking-wider">Recent Settlement History</h3>
              <div className="flex flex-col gap-3 max-h-[500px] overflow-y-auto pr-1">
                {recentSettlements.length === 0 ? (
                  <div className="p-6 text-center bg-surface-secondary border border-border-color/30 rounded-2xl">
                    <p className="text-xs text-text-muted">No settlements logged yet.</p>
                  </div>
                ) : (
                  recentSettlements.map((set) => {
                    const statusMeta = getSettlementStatusMeta(set.status);
                    return (
                    <Link
                      key={set.id}
                      to={`/groups/${set.groupId}/settlements/${set.id}`}
                      className="block group"
                    >
                      <GlassPanel
                        variant="subtle"
                        className="p-4 flex items-center justify-between border border-border-color/30 rounded-2xl hover:bg-surface-hover hover:border-border-color transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="text-[9px] font-semibold text-text-muted block mb-0.5 uppercase tracking-wide">
                            {set.groupName}
                          </span>
                          <div className="flex items-center gap-1.5 font-semibold text-text-primary text-xs">
                            <span className="truncate max-w-[80px]">{set.payerName}</span>
                            <ArrowLeftRight className="h-3 w-3 text-text-muted shrink-0" />
                            <span className="truncate max-w-[80px]">{set.receiverName}</span>
                          </div>
                          <span className="text-[10px] text-text-muted mt-1 block">
                            {formatTimestamp(set.createdAt)}
                          </span>
                        </div>
                        <div className="text-right flex-shrink-0 flex items-center gap-2">
                          <div>
                            <span className="font-bold text-text-primary text-xs">
                              {formatCurrency(set.amountMinor, set.currency)}
                            </span>
                            <div className="mt-0.5 flex justify-end">
                              <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold ${statusMeta.badgeClass}`}>
                                {statusMeta.label}
                              </span>
                            </div>
                          </div>
                          <ArrowUpRight className="h-4 w-4 text-text-muted group-hover:text-text-primary transition-colors" />
                        </div>
                      </GlassPanel>
                    </Link>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
};
export default GlobalSettlementsPage;
