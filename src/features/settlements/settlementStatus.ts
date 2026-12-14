import type { SettlementDocument, SettlementStatus } from "@fairtab/domain";
import type { GroupMemberDocument } from "../groups/memberSchema";
import { parseTimestamp } from "../../utils/format";

export const AUTO_APPROVE_DELAY_MS = 24 * 60 * 60 * 1000;
export const REMINDER_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export interface SettlementStatusMeta {
  label: string;
  badgeClass: string;
  isSettled: boolean;
}

const STATUS_META: Record<SettlementStatus, SettlementStatusMeta> = {
  active: {
    label: "Cleared",
    badgeClass: "bg-success/10 text-success border border-success/20",
    isSettled: true,
  },
  pending_approval: {
    label: "Pending Approval",
    badgeClass: "bg-warning/10 text-warning border border-warning/20",
    isSettled: false,
  },
  rejected: {
    label: "Rejected",
    badgeClass: "bg-danger/10 text-danger border border-danger/20",
    isSettled: false,
  },
  cancelled: {
    label: "Cancelled",
    badgeClass: "bg-white/5 text-text-muted border border-white/10",
    isSettled: false,
  },
  voided: {
    label: "Voided",
    badgeClass: "bg-danger/10 text-danger border border-danger/20",
    isSettled: false,
  },
};

export function getSettlementStatusMeta(status: SettlementStatus): SettlementStatusMeta {
  return STATUS_META[status] || STATUS_META.active;
}

export function canApproveOrRejectSettlement(
  settlement: Pick<SettlementDocument, "status" | "payerId" | "receiverId" | "createdBy">,
  currentUid: string | undefined,
  currentUserRole: string,
  members: GroupMemberDocument[]
): boolean {
  if (!currentUid || settlement.status !== "pending_approval" || currentUserRole === "viewer") {
    return false;
  }
  const isOwnerOrAdmin = currentUserRole === "owner" || currentUserRole === "admin";
  const receiver = members.find((m) => m.id === settlement.receiverId);
  if (receiver?.kind === "placeholder") {
    return isOwnerOrAdmin;
  }
  if (receiver && receiver.status === "active" && receiver.userId === currentUid) {
    return true;
  }
  const payer = members.find((m) => m.id === settlement.payerId);
  const isPayerOrCreator =
    settlement.createdBy === currentUid || Boolean(payer && payer.userId === currentUid);
  return isOwnerOrAdmin && !isPayerOrCreator;
}

export function canCancelPendingSettlement(
  settlement: Pick<SettlementDocument, "status" | "payerId" | "createdBy">,
  currentUid: string | undefined,
  currentUserRole: string,
  members: GroupMemberDocument[]
): boolean {
  if (!currentUid || settlement.status !== "pending_approval" || currentUserRole === "viewer") {
    return false;
  }
  if (settlement.createdBy === currentUid) {
    return true;
  }
  const payer = members.find((m) => m.id === settlement.payerId);
  if (payer?.kind === "placeholder") {
    return currentUserRole === "owner" || currentUserRole === "admin";
  }
  return Boolean(payer && payer.userId === currentUid);
}

export function canVoidActiveSettlement(
  settlement: Pick<SettlementDocument, "status" | "payerId" | "receiverId" | "createdBy" | "approvedBy">,
  currentUid: string | undefined,
  currentUserRole: string,
  members: GroupMemberDocument[]
): boolean {
  if (!currentUid || settlement.status !== "active" || currentUserRole === "viewer") {
    return false;
  }
  const isOwnerOrAdmin = currentUserRole === "owner" || currentUserRole === "admin";
  const payer = members.find((m) => m.id === settlement.payerId);
  const receiver = members.find((m) => m.id === settlement.receiverId);

  if (payer?.kind === "placeholder" || receiver?.kind === "placeholder") {
    return isOwnerOrAdmin;
  }

  const isReceiver = Boolean(
    receiver && receiver.status === "active" && receiver.userId === currentUid
  );
  const isPayerCreator = Boolean(
    payer && payer.userId === currentUid && settlement.createdBy === currentUid
  );
  const isOriginalApproverParticipant =
    (Boolean(payer && payer.userId === currentUid) ||
      Boolean(receiver && receiver.userId === currentUid)) &&
    (settlement.createdBy === currentUid || settlement.approvedBy === currentUid);

  return isReceiver || isPayerCreator || isOriginalApproverParticipant;
}

export function canRemindPendingSettlement(
  settlement: Pick<SettlementDocument, "status" | "payerId" | "createdBy">,
  currentUid: string | undefined,
  currentUserRole: string,
  members: GroupMemberDocument[]
): boolean {
  if (!currentUid || settlement.status !== "pending_approval" || currentUserRole === "viewer") {
    return false;
  }
  if (currentUserRole === "owner" || currentUserRole === "admin") {
    return true;
  }
  if (settlement.createdBy === currentUid) {
    return true;
  }
  const payer = members.find((m) => m.id === settlement.payerId);
  return Boolean(payer && payer.userId === currentUid);
}

export function getAutoApproveDeadlineMs(
  settlement: Pick<SettlementDocument, "createdAt" | "autoApproveAt">
): number | null {
  const explicit = parseTimestamp(settlement.autoApproveAt)?.getTime();
  if (explicit) return explicit;
  const created = parseTimestamp(settlement.createdAt)?.getTime();
  return created ? created + AUTO_APPROVE_DELAY_MS : null;
}

export function isAutoApproveExpired(
  settlement: Pick<SettlementDocument, "status" | "createdAt" | "autoApproveAt">,
  nowMs: number = Date.now()
): boolean {
  if (settlement.status !== "pending_approval") return false;
  const deadline = getAutoApproveDeadlineMs(settlement);
  return deadline !== null && deadline <= nowMs;
}

export function getAutoApproveRemainingText(
  settlement: Pick<SettlementDocument, "status" | "createdAt" | "autoApproveAt">,
  nowMs: number = Date.now()
): string | null {
  if (settlement.status !== "pending_approval") return null;
  const deadline = getAutoApproveDeadlineMs(settlement);
  if (!deadline) return "Auto-approves after 24h";
  const remainingMs = deadline - nowMs;
  if (remainingMs <= 0) return "Auto-approving shortly";
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours >= 1) {
    return mins > 0 ? `Auto-approves in ${hours}h ${mins}m` : `Auto-approves in ${hours}h`;
  }
  return `Auto-approves in ${mins}m`;
}

export function getReminderCooldownRemainingMs(
  settlement: Pick<SettlementDocument, "lastRemindedAt">,
  nowMs: number = Date.now()
): number {
  const lastRemindedMs = parseTimestamp(settlement.lastRemindedAt)?.getTime();
  if (!lastRemindedMs) return 0;
  return Math.max(0, REMINDER_COOLDOWN_MS - (nowMs - lastRemindedMs));
}
