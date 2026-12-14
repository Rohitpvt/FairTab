import type { SettlementStatus } from "./types.js";

export interface BalancePayer {
  memberId: string;
  baseAmountMinor: number;
}

export interface BalanceSplit {
  memberId: string;
  baseAmountMinor: number;
}

export interface BalanceExpense {
  status: "active" | "voided";
  payers: BalancePayer[];
  splits: BalanceSplit[];
}

export interface BalanceSettlement {
  status: SettlementStatus;
  payerId: string;
  receiverId: string;
  baseAmountMinor: number;
}

export interface MemberBalance {
  memberId: string;
  netBaseMinor: number;
}

export function calculateBalances(
  expenses: BalanceExpense[],
  settlementsOrMemberIds: BalanceSettlement[] | string[],
  memberIds?: string[]
): MemberBalance[] {
  let actualSettlements: BalanceSettlement[];
  let actualMemberIds: string[];

  if (memberIds !== undefined) {
    actualSettlements = settlementsOrMemberIds as BalanceSettlement[];
    actualMemberIds = memberIds;
  } else {
    actualSettlements = [];
    actualMemberIds = settlementsOrMemberIds as string[];
  }

  const balanceMap: Record<string, number> = {};

  // Initialize all members with zero balances
  for (const memberId of actualMemberIds) {
    balanceMap[memberId] = 0;
  }

  // Process only active expenses
  for (const exp of expenses) {
    if (exp.status === "voided") {
      continue;
    }

    // Add paid amounts (for payers)
    for (const payer of exp.payers) {
      if (balanceMap[payer.memberId] === undefined) {
        balanceMap[payer.memberId] = 0;
      }
      balanceMap[payer.memberId] += payer.baseAmountMinor;
    }

    // Subtract owed amounts (for splits)
    for (const split of exp.splits) {
      if (balanceMap[split.memberId] === undefined) {
        balanceMap[split.memberId] = 0;
      }
      balanceMap[split.memberId] -= split.baseAmountMinor;
    }
  }

  // Process only active settlements (pending_approval, rejected, cancelled, and voided do not affect balances)
  for (const set of actualSettlements) {
    if (set.status !== "active") {
      continue;
    }

    // Payer (sender) of settlement gets +baseAmountMinor
    if (balanceMap[set.payerId] === undefined) {
      balanceMap[set.payerId] = 0;
    }
    balanceMap[set.payerId] += set.baseAmountMinor;

    // Receiver (recipient) gets -baseAmountMinor
    if (balanceMap[set.receiverId] === undefined) {
      balanceMap[set.receiverId] = 0;
    }
    balanceMap[set.receiverId] -= set.baseAmountMinor;
  }

  // Convert to output array sorted by member ID
  const balances: MemberBalance[] = Object.keys(balanceMap)
    .sort()
    .map((memberId) => ({
      memberId,
      netBaseMinor: balanceMap[memberId],
    }));

  // Double check zero-sum invariant
  let sum = 0;
  for (const b of balances) {
    sum += b.netBaseMinor;
  }

  if (sum !== 0) {
    // If residual rounding occurs, distribute or log warning instead of crashing UI
    console.warn(`[calculateBalances] Non-zero balance sum detected: ${sum}.`);
  }

  return balances;
}

export interface MemberPendingSettlements {
  memberId: string;
  outgoingMinor: number;
  incomingMinor: number;
  outgoingCount: number;
  incomingCount: number;
}

/**
 * Aggregates pending_approval settlements per member (in base currency minor units)
 * so the UI can display pending repayment confirmations alongside active balances.
 */
export function calculatePendingSettlements(
  settlements: BalanceSettlement[],
  memberIds: string[]
): Record<string, MemberPendingSettlements> {
  const result: Record<string, MemberPendingSettlements> = {};
  const ensureMember = (id: string) => {
    if (!result[id]) {
      result[id] = {
        memberId: id,
        outgoingMinor: 0,
        incomingMinor: 0,
        outgoingCount: 0,
        incomingCount: 0,
      };
    }
    return result[id];
  };

  for (const id of memberIds) {
    ensureMember(id);
  }

  for (const set of settlements) {
    if (set.status !== "pending_approval") {
      continue;
    }
    const payer = ensureMember(set.payerId);
    payer.outgoingMinor += set.baseAmountMinor;
    payer.outgoingCount += 1;

    const receiver = ensureMember(set.receiverId);
    receiver.incomingMinor += set.baseAmountMinor;
    receiver.incomingCount += 1;
  }

  return result;
}
