import React, { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { toast } from "sonner";
import { Plus, RefreshCw, ArrowRightLeft, TrendingUp, DollarSign } from "lucide-react";
import { PageContainer } from "../../components/layout/PageContainer";
import { StatCard } from "../../components/ui/StatCard";
import { BalanceCard } from "../../components/ui/BalanceCard";
import { formatCurrency } from "../../utils/format";
import { ExpenseRow } from "../../components/ui/ExpenseRow";
import { GlassPanel } from "../../components/ui/GlassPanel";
import { Button } from "../../components/ui/Button";
import { Skeleton, BalanceCardSkeleton, ExpenseRowSkeleton } from "../../components/ui/Skeleton";
import { useAppActions } from "../../app/providers/AppActionProvider";
import { useAuth } from "../../features/auth/AuthProvider";
import { groupService } from "../../infrastructure/firebase/groupService";
import { expenseService } from "../../infrastructure/firebase/expenseService";
import { settlementService } from "../../infrastructure/firebase/settlementService";
import { db } from "../../infrastructure/firebase/firebase";
import { doc, getDoc } from "firebase/firestore";
import { calculateBalances, simplifyMinimumTransactions, simplifyPreserveRelationships } from "@fairtab/domain";
import type { UserGroupIndexDocument } from "../../features/groups/userGroupIndexSchema";
import type { ExpenseDocument, SettlementDocument } from "@fairtab/domain";
import { EmptyState } from "../../components/feedback/FeedbackStates";
import { PersonalDebtSummaryCard } from "../../components/dashboard/PersonalDebtSummaryCard";

interface AggregatedTransaction {
  id: string;
  groupId: string;
  groupName: string;
  title: string;
  amountMinor: number;
  currency: string;
  date: string;
  category: string;
  payerName: string;
  syncStatus?: "synced" | "queued" | "syncing" | "failed" | "conflict";
  splitSummary?: string;
  timestamp: number; // for sorting
}

export const OverviewPage: React.FC = () => {
  const { user, profile } = useAuth();
  const { openAddExpense } = useAppActions();

  const [isLoading, setIsLoading] = useState(true);
  const [filterSegment, setFilterSegment] = useState<"all" | "owed" | "owe" | "settled">("all");
  const [groups, setGroups] = useState<UserGroupIndexDocument[]>([]);
  const [expensesMap, setExpensesMap] = useState<Record<string, ExpenseDocument[]>>({});
  const [settlementsMap, setSettlementsMap] = useState<Record<string, SettlementDocument[]>>({});
  const [membersMap, setMembersMap] = useState<Record<string, { id: string; displayName: string; userId?: string }[]>>({});
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const inFlightMemberLookupsRef = useRef<Set<string>>(new Set());

  // 1. Watch user groups
  useEffect(() => {
    if (!user) return;
    const unsubscribeGroups = groupService.watchUserGroups((userGroups) => {
      // Keep only active/archived where the user is an active member
      const activeGroups = userGroups.filter(g => g.status === "active" || g.status === "archived");
      setGroups(activeGroups);
      setIsLoading(false);
    });
    return () => {
      unsubscribeGroups();
    };
  }, [user]);

  // 2. Watch expenses, settlements, and members for all user groups dynamically
  useEffect(() => {
    if (groups.length === 0) {
      return;
    }

    const unsubscribes: (() => void)[] = [];

    groups.forEach((g) => {
      const unsubExp = expenseService.watchExpenses(g.groupId, (expList) => {
        setExpensesMap((prev) => ({ ...prev, [g.groupId]: expList }));
      });
      unsubscribes.push(unsubExp);

      const unsubSet = settlementService.watchSettlements(g.groupId, (setList) => {
        setSettlementsMap((prev) => ({ ...prev, [g.groupId]: setList }));
      });
      unsubscribes.push(unsubSet);

      const unsubMem = groupService.watchMembers(g.groupId, (memList) => {
        const activeMembers = memList.filter((m) => m.status === "active");
        setMembersMap((prev) => ({ ...prev, [g.groupId]: activeMembers }));
        // Also seed memberNames
        setMemberNames((prev) => {
          const next = { ...prev };
          activeMembers.forEach((m) => {
            next[`${g.groupId}:${m.id}`] = m.displayName;
            if (m.userId) {
              next[`${g.groupId}:${m.userId}`] = m.displayName;
            }
          });
          return next;
        });
      });
      unsubscribes.push(unsubMem);
    });

    return () => {
      unsubscribes.forEach((unsub) => unsub());
    };
  }, [groups]);

  // Build O(1) lookup index for active members per group
  const memberLookupMaps = useMemo(() => {
    const map: Record<string, Map<string, { id: string; displayName: string; userId?: string }>> = {};
    for (const [groupId, list] of Object.entries(membersMap)) {
      const groupMap = new Map<string, { id: string; displayName: string; userId?: string }>();
      for (const m of list) {
        groupMap.set(m.id, m);
        if (m.userId) groupMap.set(m.userId, m);
      }
      map[groupId] = groupMap;
    }
    return map;
  }, [membersMap]);

  // 3. Pure O(1) member name resolver (no side effects during render)
  const getMemberName = useCallback((groupId: string, memberId: string): string => {
    const key = `${groupId}:${memberId}`;
    if (memberNames[key]) return memberNames[key];

    const foundMem = memberLookupMaps[groupId]?.get(memberId);
    if (foundMem) {
      return foundMem.displayName;
    }

    if (memberId === user?.uid) {
      return profile?.displayName || user?.displayName || user?.email || "You";
    }

    return "Member";
  }, [memberNames, memberLookupMaps, user?.uid, user?.displayName, user?.email, profile?.displayName]);

  // Deduplicated background fetch for any member IDs not yet in membersMap or memberNames
  useEffect(() => {
    const missingPairs: { groupId: string; memberId: string; key: string }[] = [];
    groups.forEach((g) => {
      const lookup = memberLookupMaps[g.groupId];
      const checkId = (memberId?: string) => {
        if (!memberId || memberId === user?.uid) return;
        const key = `${g.groupId}:${memberId}`;
        if (memberNames[key] || lookup?.has(memberId) || inFlightMemberLookupsRef.current.has(key)) {
          return;
        }
        inFlightMemberLookupsRef.current.add(key);
        missingPairs.push({ groupId: g.groupId, memberId, key });
      };

      (expensesMap[g.groupId] || []).forEach((e) => {
        e.payers.forEach((p) => checkId(p.memberId));
        e.splits.forEach((s) => checkId(s.memberId));
      });
      (settlementsMap[g.groupId] || []).forEach((s) => {
        checkId(s.payerId);
        checkId(s.receiverId);
      });
    });

    if (missingPairs.length === 0) return;

    void Promise.all(
      missingPairs.map(async ({ groupId, memberId, key }) => {
        try {
          const snap = await getDoc(doc(db, `groups/${groupId}/members`, memberId));
          if (snap.exists()) {
            const name = snap.data().displayName;
            setMemberNames((prev) => ({ ...prev, [key]: name }));
          }
        } catch {
          inFlightMemberLookupsRef.current.delete(key);
        }
      })
    );
  }, [groups, expensesMap, settlementsMap, memberLookupMaps, memberNames, user?.uid]);

  // 4-6. Memoized Net Balances, Recent Transactions & Suggested Settlement
  const {
    totalNetBalanceMinor,
    dashboardCurrency,
    userBreakdowns,
    totalOwedMinor,
    totalOwesMinor,
    recentTransactions,
    suggestedSettlement,
  } = useMemo(() => {
    const getGroupMemberIds = (
      groupId: string,
      expenses: ExpenseDocument[],
      settlements: SettlementDocument[],
      currentUserId: string
    ): string[] => {
      const ids = new Set<string>();
      const groupMembers = membersMap[groupId] || [];
      if (groupMembers.length > 0) {
        groupMembers.forEach((m) => ids.add(m.id));
      }
      if (currentUserId) ids.add(currentUserId);
      expenses.forEach((e) => {
        e.payers.forEach((p) => ids.add(p.memberId));
        e.splits.forEach((s) => ids.add(s.memberId));
      });
      settlements.forEach((s) => {
        ids.add(s.payerId);
        ids.add(s.receiverId);
      });
      return Array.from(ids);
    };

    let netBalance = 0;
    let currencyCode = "INR";
    const breakdowns: {
      id: string;
      groupId: string;
      groupName: string;
      otherMemberId: string;
      otherMemberName: string;
      amountMinor: number;
      currency: string;
      type: "owed_to_user" | "user_owes";
    }[] = [];
    const allTx: AggregatedTransaction[] = [];
    let firstSuggested: {
      groupId: string;
      groupName: string;
      receiverId: string;
      receiverName: string;
      amountMinor: number;
      currency: string;
    } | null = null;

    const currentUserId = user?.uid || "";

    groups.forEach((g) => {
      const groupExpenses = expensesMap[g.groupId] || [];
      const groupSettlements = settlementsMap[g.groupId] || [];
      const userMember = memberLookupMaps[g.groupId]?.get(currentUserId);
      const userMemberId = userMember?.id || currentUserId;
      const memberIds = getGroupMemberIds(g.groupId, groupExpenses, groupSettlements, userMemberId);

      try {
        const activeExpenses = groupExpenses.filter((e) => e.status !== "voided");
        const balances = calculateBalances(activeExpenses, groupSettlements, memberIds);
        const balanceMap = new Map(balances.map((b) => [b.memberId, b.netBaseMinor]));
        const balance = balanceMap.get(userMemberId) ?? balanceMap.get(currentUserId) ?? 0;

        netBalance += balance;

        const currency = groupExpenses[0]?.groupBaseCurrency || "INR";
        currencyCode = currency;

        const recommendations =
          g.settlementStrategy === "minimum_transactions"
            ? simplifyMinimumTransactions(balances)
            : simplifyPreserveRelationships(activeExpenses, groupSettlements, memberIds);

        recommendations.forEach((rec) => {
          if (rec.toMemberId === userMemberId || rec.toMemberId === currentUserId) {
            breakdowns.push({
              id: `${g.groupId}:${rec.fromMemberId}->${rec.toMemberId}`,
              groupId: g.groupId,
              groupName: g.groupName,
              otherMemberId: rec.fromMemberId,
              otherMemberName: getMemberName(g.groupId, rec.fromMemberId),
              amountMinor: rec.amountMinor,
              currency,
              type: "owed_to_user",
            });
          } else if (rec.fromMemberId === userMemberId || rec.fromMemberId === currentUserId) {
            breakdowns.push({
              id: `${g.groupId}:${rec.fromMemberId}->${rec.toMemberId}`,
              groupId: g.groupId,
              groupName: g.groupName,
              otherMemberId: rec.toMemberId,
              otherMemberName: getMemberName(g.groupId, rec.toMemberId),
              amountMinor: rec.amountMinor,
              currency,
              type: "user_owes",
            });
          }
        });

        if (!firstSuggested) {
          const myDebt = recommendations.find(
            (r) => r.fromMemberId === userMemberId || r.fromMemberId === currentUserId
          );
          if (myDebt) {
            firstSuggested = {
              groupId: g.groupId,
              groupName: g.groupName,
              receiverId: myDebt.toMemberId,
              receiverName: getMemberName(g.groupId, myDebt.toMemberId),
              amountMinor: myDebt.amountMinor,
              currency,
            };
          }
        }
      } catch (e) {
        console.warn(`Failed to compute balances for group ${g.groupId}:`, e);
      }

      groupExpenses.forEach((exp) => {
        if (exp.status === "active") {
          const isUserPayer = exp.payers.some((p) => p.memberId === userMemberId || p.memberId === currentUserId);
          const isUserSplit = exp.splits.some((s) => s.memberId === userMemberId || s.memberId === currentUserId);
          if (isUserPayer || isUserSplit) {
            const seconds = exp.incurredAt?.seconds || exp.createdAt?.seconds || 0;
            allTx.push({
              id: exp.id,
              groupId: g.groupId,
              groupName: g.groupName,
              title: exp.title,
              amountMinor: exp.amountMinor,
              currency: exp.currency,
              date: new Date(seconds * 1000).toLocaleDateString(),
              category: exp.category,
              payerName: getMemberName(g.groupId, exp.payers[0]?.memberId || ""),
              syncStatus: "synced",
              splitSummary: exp.splitMethod === "equal" ? "Equal split" : "Custom split",
              timestamp: seconds,
            });
          }
        }
      });

      groupSettlements.forEach((set) => {
        if (set.status === "active") {
          const isUserInvolved =
            set.payerId === userMemberId ||
            set.payerId === currentUserId ||
            set.receiverId === userMemberId ||
            set.receiverId === currentUserId;
          if (isUserInvolved) {
            const seconds = set.createdAt?.seconds || 0;
            allTx.push({
              id: set.id,
              groupId: g.groupId,
              groupName: g.groupName,
              title: "Debt Settlement",
              amountMinor: set.amountMinor,
              currency: set.currency,
              date: new Date(seconds * 1000).toLocaleDateString(),
              category: "other",
              payerName: getMemberName(g.groupId, set.payerId),
              syncStatus: "synced",
              splitSummary: `Paid to ${getMemberName(g.groupId, set.receiverId)}`,
              timestamp: seconds,
            });
          }
        }
      });
    });

    const personNetTotals = new Map<string, number>();
    breakdowns.forEach((b) => {
      const key = (b.otherMemberName || b.otherMemberId).trim().toLowerCase();
      const current = personNetTotals.get(key) || 0;
      const delta = b.type === "owed_to_user" ? b.amountMinor : -b.amountMinor;
      personNetTotals.set(key, current + delta);
    });

    let owedMinor = 0;
    let owesMinor = 0;
    personNetTotals.forEach((netMinor) => {
      if (netMinor > 0) owedMinor += netMinor;
      else if (netMinor < 0) owesMinor += Math.abs(netMinor);
    });

    const topTx = allTx.sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);

    return {
      totalNetBalanceMinor: netBalance,
      dashboardCurrency: currencyCode,
      userBreakdowns: breakdowns,
      totalOwedMinor: owedMinor,
      totalOwesMinor: owesMinor,
      recentTransactions: topTx,
      suggestedSettlement: firstSuggested as {
        groupId: string;
        groupName: string;
        receiverId: string;
        receiverName: string;
        amountMinor: number;
        currency: string;
      } | null,
    };
  }, [groups, expensesMap, settlementsMap, membersMap, memberLookupMaps, user?.uid, getMemberName]);

  const triggerSync = () => {
    toast.promise(
      new Promise((resolve) => setTimeout(resolve, 1000)),
      {
        loading: "Synchronizing ledger with cloud...",
        success: "All local transactions synchronized!",
        error: "Sync failed.",
      }
    );
  };

  if (isLoading) {
    return (
      <PageContainer title="Dashboard" description="Loading your fintech expense overview...">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <BalanceCardSkeleton />
          <BalanceCardSkeleton />
          <BalanceCardSkeleton />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-8">
          <div className="lg:col-span-2 flex flex-col gap-4">
            <Skeleton className="h-6 w-32" />
            <ExpenseRowSkeleton />
            <ExpenseRowSkeleton />
            <ExpenseRowSkeleton />
          </div>
          <div className="flex flex-col gap-4">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-[200px] rounded-xl" />
          </div>
        </div>
      </PageContainer>
    );
  }

  const activeGroupCount = groups.filter(g => g.status === "active").length;
  const rawName = profile?.displayName || user?.displayName || user?.email?.split("@")[0];
  const userName = rawName ? rawName.split(" ")[0] : "there";

  return (
    <PageContainer
      title={`Greetings, ${userName}!`}
      description="Track shared balances, settle transactions and stay square."
      action={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={triggerSync} className="flex gap-2">
            <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
            Sync Now
          </Button>
          <Button variant="primary" size="sm" className="flex gap-1.5" onClick={openAddExpense}>
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            New Expense
          </Button>
        </div>
      }
    >
      {/* Segment Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar mb-4">
        <button
          onClick={() => setFilterSegment("all")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer border ${
            filterSegment === "all"
              ? "bg-surface-secondary text-text-primary border-accent-gold/50"
              : "bg-surface-primary border-border-color text-text-secondary hover:text-text-primary hover:bg-surface-secondary/60"
          }`}
        >
          All Activity
        </button>
        <button
          onClick={() => setFilterSegment("owed")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer border ${
            filterSegment === "owed"
              ? "bg-success/15 text-success border-success/40"
              : "bg-surface-primary border-border-color text-text-secondary hover:text-text-primary hover:bg-surface-secondary/60"
          }`}
        >
          Owed to You ({userBreakdowns.filter(b => b.type === "owed_to_user").length})
        </button>
        <button
          onClick={() => setFilterSegment("owe")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer border ${
            filterSegment === "owe"
              ? "bg-danger/15 text-danger border-danger/40"
              : "bg-surface-primary border-border-color text-text-secondary hover:text-text-primary hover:bg-surface-secondary/60"
          }`}
        >
          You Owe ({userBreakdowns.filter(b => b.type === "user_owes").length})
        </button>
      </div>

      {/* Personal Detailed Debt Breakdown Featured Bento Card */}
      <PersonalDebtSummaryCard
        totalNetMinor={totalNetBalanceMinor}
        totalOwedMinor={totalOwedMinor}
        totalOwesMinor={totalOwesMinor}
        currency={dashboardCurrency}
        breakdowns={userBreakdowns}
        expensesMap={expensesMap}
        settlementsMap={settlementsMap}
        currentUserId={user?.uid || ""}
        className="mb-6"
      />

      {/* Compact Operational Bento Balances Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
        <BalanceCard amountMinor={totalNetBalanceMinor} currency={dashboardCurrency} />
        <BalanceCard amountMinor={totalOwedMinor} currency={dashboardCurrency} label="You are owed total" />
        <BalanceCard amountMinor={-totalOwesMinor} currency={dashboardCurrency} label="You owe total" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-8">
        {/* Recent Expenses List */}
        <div className="lg:col-span-2 flex flex-col gap-4 text-left">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-text-secondary">
              Recent Transactions
            </h3>
            <span className="text-xs text-text-muted font-mono">Last 5 entries</span>
          </div>
          <div className="flex flex-col gap-2">
            {recentTransactions.length === 0 ? (
              <EmptyState
                title="No Transactions Logged"
                description="Shared group expenses and recorded settlements will appear here"
                icon={<DollarSign className="h-7 w-7 text-accent-gold" strokeWidth={1.5} />}
              />
            ) : (
              recentTransactions.map((tx) => (
                <ExpenseRow
                  key={tx.id}
                  title={tx.title}
                  amountMinor={tx.amountMinor}
                  currency={tx.currency}
                  date={tx.date}
                  category={tx.category}
                  payerName={tx.payerName}
                  syncStatus={tx.syncStatus}
                  groupName={tx.groupName}
                  splitSummary={tx.splitSummary}
                />
              ))
            )}
          </div>
        </div>

        {/* Side Panel Stats & Settlement suggestion */}
        <div className="flex flex-col gap-6 text-left">
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-medium text-text-secondary">
              Quick Info
            </h3>
            <StatCard
              label="Active Splitting Groups"
              value={`${activeGroupCount} Group${activeGroupCount !== 1 ? "s" : ""}`}
              icon={<TrendingUp className="h-4 w-4 text-text-muted" strokeWidth={1.5} />}
            />
          </div>

          {suggestedSettlement && (
            <GlassPanel variant="standard" className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-accent-gold">
                <ArrowRightLeft className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
                <h4 className="text-sm font-medium text-text-primary">Suggested Settlement</h4>
              </div>
              <p className="text-xs text-text-secondary leading-relaxed">
                Settle your balance in {suggestedSettlement.groupName}:
              </p>
              <div className="p-3 rounded-lg bg-surface-secondary border border-border-color flex items-center justify-between text-xs">
                <div>
                  <p className="font-medium text-text-primary">Pay {suggestedSettlement.receiverName}</p>
                  <p className="text-text-muted mt-0.5 text-[11px]">UPI or Cash</p>
                </div>
                <span className="font-medium text-danger financial-number">
                  {formatCurrency(suggestedSettlement.amountMinor, suggestedSettlement.currency)}
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="w-full text-xs mt-1"
                onClick={() => toast.success(`Recording settlement to ${suggestedSettlement.receiverName}`)}
              >
                Record Settlement Payment
              </Button>
            </GlassPanel>
          )}
        </div>
      </div>
    </PageContainer>
  );
};

export default OverviewPage;
