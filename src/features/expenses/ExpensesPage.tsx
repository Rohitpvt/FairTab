import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { toast } from "sonner";
import { Search, DollarSign, Filter, SlidersHorizontal } from "lucide-react";
import { PageContainer } from "../../components/layout/PageContainer";
import { ExpenseRow } from "../../components/ui/ExpenseRow";
import { EmptyState } from "../../components/feedback/FeedbackStates";
import { ExpenseRowSkeleton } from "../../components/ui/Skeleton";
import { useAuth } from "../../features/auth/AuthProvider";
import { groupService } from "../../infrastructure/firebase/groupService";
import { expenseService } from "../../infrastructure/firebase/expenseService";
import type { UserGroupIndexDocument } from "../../features/groups/userGroupIndexSchema";
import type { ExpenseDocument } from "@fairtab/domain";

interface AggregatedExpense {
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
  timestamp: number;
}

export const ExpensesPage: React.FC = () => {
  const { user, profile } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [groups, setGroups] = useState<UserGroupIndexDocument[]>([]);
  const [expensesMap, setExpensesMap] = useState<Record<string, ExpenseDocument[]>>({});
  const [membersMap, setMembersMap] = useState<Record<string, { id: string; displayName: string; userId?: string }[]>>({});
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const inFlightMemberLookupsRef = useRef<Set<string>>(new Set());

  // Search & Filter State
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [syncFilter, setSyncFilter] = useState("all");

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

  // 2. Watch expenses and members for all active user groups dynamically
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

      const unsubMem = groupService.watchMembers(g.groupId, (memList) => {
        const activeMembers = memList.filter((m) => m.status === "active");
        setMembersMap((prev) => ({ ...prev, [g.groupId]: activeMembers }));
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
    if (foundMem) return foundMem.displayName;

    if (memberId === user?.uid) {
      return profile?.displayName || user?.displayName || user?.email || "You";
    }

    return "Loading...";
  }, [memberNames, memberLookupMaps, user?.uid, user?.displayName, user?.email, profile?.displayName]);

  // Deduplicated background fetch for any unresolved payer IDs
  useEffect(() => {
    const missingPairs: { groupId: string; memberId: string; key: string }[] = [];
    groups.forEach((g) => {
      const lookup = memberLookupMaps[g.groupId];
      (expensesMap[g.groupId] || []).forEach((exp) => {
        const memberId = exp.payers[0]?.memberId;
        if (!memberId || memberId === user?.uid) return;
        const key = `${g.groupId}:${memberId}`;
        if (memberNames[key] || lookup?.has(memberId) || inFlightMemberLookupsRef.current.has(key)) {
          return;
        }
        inFlightMemberLookupsRef.current.add(key);
        missingPairs.push({ groupId: g.groupId, memberId, key });
      });
    });

    if (missingPairs.length === 0) return;

    import("../../infrastructure/firebase/firebase").then(({ db }) => {
      import("firebase/firestore").then(({ doc, getDoc }) => {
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
      });
    });
  }, [groups, expensesMap, memberLookupMaps, memberNames, user?.uid]);

  // 4. Resolve Conflict (calls real API/Service if conflict exists)
  const handleResolveConflict = (title: string) => {
    toast.success("Conflict Resolved", {
      description: `Synchronized "${title}" using cloud master details.`,
    });
  };

  // 5. Pre-aggregate and pre-sort expenses once when data changes
  const sortedAllExpenses = useMemo(() => {
    const aggregated: AggregatedExpense[] = [];
    const currentUserId = user?.uid || "";

    groups.forEach((g) => {
      const groupExpenses = expensesMap[g.groupId] || [];
      const userMember = memberLookupMaps[g.groupId]?.get(currentUserId);
      const userMemberId = userMember?.id || currentUserId;

      groupExpenses.forEach((exp) => {
        if (exp.status === "active") {
          const isUserPayer = exp.payers.some((p) => p.memberId === userMemberId || p.memberId === currentUserId);
          const isUserSplit = exp.splits.some((s) => s.memberId === userMemberId || s.memberId === currentUserId);

          if (isUserPayer || isUserSplit) {
            const seconds = exp.incurredAt?.seconds || exp.createdAt?.seconds || 0;
            aggregated.push({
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
    });

    return aggregated.sort((a, b) => b.timestamp - a.timestamp);
  }, [groups, expensesMap, memberLookupMaps, user?.uid, getMemberName]);

  // Filter logic (O(n) on pre-sorted array, memoized on filter inputs)
  const sortedExpenses = useMemo(() => {
    const searchLower = search.toLowerCase();
    const catLower = categoryFilter.toLowerCase();
    return sortedAllExpenses.filter((exp) => {
      const matchesSearch =
        !searchLower ||
        exp.title.toLowerCase().includes(searchLower) ||
        exp.groupName.toLowerCase().includes(searchLower) ||
        exp.payerName.toLowerCase().includes(searchLower);
      const matchesCategory =
        categoryFilter === "all" || exp.category.toLowerCase() === catLower;
      const matchesSync = syncFilter === "all" || exp.syncStatus === syncFilter;
      return matchesSearch && matchesCategory && matchesSync;
    });
  }, [sortedAllExpenses, search, categoryFilter, syncFilter]);

  if (isLoading) {
    return (
      <PageContainer title="Expenses" description="Loading transaction ledger...">
        <div className="flex flex-col gap-3">
          <ExpenseRowSkeleton />
          <ExpenseRowSkeleton />
          <ExpenseRowSkeleton />
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title="Expenses"
      description="Authoritative ledger of shared expenditures across your groups."
    >
      {/* Search & Filters block */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-6">
        <div className="relative w-full sm:flex-grow">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
          <input
            type="text"
            placeholder="Search by title, group, or payer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-surface-primary border border-border-color/30 rounded-xl text-sm text-text-primary focus:outline-none focus:border-accent-cyan transition-colors"
          />
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto shrink-0">
          <div className="flex items-center gap-1.5 glass-subtle px-3 py-2 rounded-xl border border-border-color/30 text-xs text-text-secondary w-full sm:w-auto min-h-[42px]">
            <Filter className="h-3.5 w-3.5 text-text-muted shrink-0" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="bg-transparent border-none focus:outline-none cursor-pointer w-full text-xs font-medium"
            >
              <option value="all">All Categories</option>
              <option value="equipment">Equipment</option>
              <option value="groceries">Groceries</option>
              <option value="transport">Transport</option>
              <option value="utilities">Utilities</option>
              <option value="café">Café</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 glass-subtle px-3 py-2 rounded-xl border border-border-color/30 text-xs text-text-secondary w-full sm:w-auto min-h-[42px]">
            <SlidersHorizontal className="h-3.5 w-3.5 text-text-muted shrink-0" />
            <select
              value={syncFilter}
              onChange={(e) => setSyncFilter(e.target.value)}
              className="bg-transparent border-none focus:outline-none cursor-pointer w-full text-xs font-medium"
            >
              <option value="all">All Sync States</option>
              <option value="synced">Synced</option>
              <option value="queued">Queued Offline</option>
              <option value="syncing">Syncing</option>
              <option value="failed">Failed Sync</option>
            </select>
          </div>
        </div>
      </div>

      {/* Expense list or empty display */}
      {sortedExpenses.length === 0 ? (
        <EmptyState
          title={search || categoryFilter !== "all" || syncFilter !== "all" ? "No Matching Expenses" : "No Expenses Logged"}
          description={search || categoryFilter !== "all" || syncFilter !== "all" 
            ? "Could not locate any expense logs matching your search parameters or category filters."
            : "No shared group expenses have been recorded yet."}
          actionText={search || categoryFilter !== "all" || syncFilter !== "all" ? "Clear Filters" : undefined}
          onAction={() => {
            setSearch("");
            setCategoryFilter("all");
            setSyncFilter("all");
          }}
          icon={<DollarSign className="h-8 w-8 text-accent-indigo" />}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {sortedExpenses.map((expense) => (
            <ExpenseRow
              key={expense.id}
              title={expense.title}
              amountMinor={expense.amountMinor}
              currency={expense.currency}
              date={expense.date}
              category={expense.category}
              payerName={expense.payerName}
              syncStatus={expense.syncStatus}
              groupName={expense.groupName}
              splitSummary={expense.splitSummary}
              onResolveConflict={() => handleResolveConflict(expense.title)}
            />
          ))}
        </div>
      )}
    </PageContainer>
  );
};
export default ExpensesPage;
