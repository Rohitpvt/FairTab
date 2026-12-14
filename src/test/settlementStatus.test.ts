import { describe, test, expect } from "vitest";
import { calculatePendingSettlements } from "@fairtab/domain";
import {
  AUTO_APPROVE_DELAY_MS,
  REMINDER_COOLDOWN_MS,
  canApproveOrRejectSettlement,
  canRemindPendingSettlement,
  canVoidActiveSettlement,
  getAutoApproveRemainingText,
  getReminderCooldownRemainingMs,
  isAutoApproveExpired,
} from "../features/settlements/settlementStatus";
import type { GroupMemberDocument } from "../features/groups/memberSchema";

const MEMBERS: GroupMemberDocument[] = [
  {
    id: "m-payer",
    groupId: "g1",
    kind: "account",
    userId: "uid-payer",
    displayName: "User A",
    displayNameLower: "user a",
    role: "member",
    status: "active",
    version: 1,
    schemaVersion: 1,
    createdAt: null,
    createdBy: "uid-owner",
    updatedAt: null,
    updatedBy: "uid-owner",
  },
  {
    id: "m-receiver",
    groupId: "g1",
    kind: "account",
    userId: "uid-receiver",
    displayName: "User B",
    displayNameLower: "user b",
    role: "member",
    status: "active",
    version: 1,
    schemaVersion: 1,
    createdAt: null,
    createdBy: "uid-owner",
    updatedAt: null,
    updatedBy: "uid-owner",
  },
  {
    id: "m-admin",
    groupId: "g1",
    kind: "account",
    userId: "uid-admin",
    displayName: "Admin User",
    displayNameLower: "admin user",
    role: "admin",
    status: "active",
    version: 1,
    schemaVersion: 1,
    createdAt: null,
    createdBy: "uid-owner",
    updatedAt: null,
    updatedBy: "uid-owner",
  },
];

describe("Settlement approval, admin override, remind, and dispute permissions", () => {
  test("allows recipient or non-payer admin/owner to approve pending settlement, but blocks payer admin self-approval", () => {
    const pending = {
      status: "pending_approval" as const,
      payerId: "m-payer",
      receiverId: "m-receiver",
      createdBy: "uid-payer",
    };

    expect(canApproveOrRejectSettlement(pending, "uid-receiver", "member", MEMBERS)).toBe(true);
    expect(canApproveOrRejectSettlement(pending, "uid-admin", "admin", MEMBERS)).toBe(true);
    expect(canApproveOrRejectSettlement(pending, "uid-payer", "admin", MEMBERS)).toBe(false);
    expect(canApproveOrRejectSettlement(pending, "uid-payer", "member", MEMBERS)).toBe(false);
    expect(canApproveOrRejectSettlement(pending, "uid-admin", "viewer", MEMBERS)).toBe(false);
  });

  test("allows receiver to void/dispute an auto-approved or admin-approved active settlement", () => {
    const autoApproved = {
      status: "active" as const,
      payerId: "m-payer",
      receiverId: "m-receiver",
      createdBy: "uid-payer",
      approvedBy: "system:auto_approve",
    };

    expect(canVoidActiveSettlement(autoApproved, "uid-receiver", "member", MEMBERS)).toBe(true);
    expect(canVoidActiveSettlement(autoApproved, "uid-payer", "member", MEMBERS)).toBe(true);
    expect(canVoidActiveSettlement(autoApproved, "uid-admin", "admin", MEMBERS)).toBe(false);
  });

  test("canRemindPendingSettlement permits payer, creator, or admin/owner", () => {
    const pending = {
      status: "pending_approval" as const,
      payerId: "m-payer",
      createdBy: "uid-payer",
    };

    expect(canRemindPendingSettlement(pending, "uid-payer", "member", MEMBERS)).toBe(true);
    expect(canRemindPendingSettlement(pending, "uid-admin", "admin", MEMBERS)).toBe(true);
    expect(canRemindPendingSettlement(pending, "uid-receiver", "member", MEMBERS)).toBe(false);
  });

  test("auto-approve countdown and expiration helpers handle 24h window", () => {
    const now = 1_700_000_000_000;
    const createdAt = new Date(now - 2 * 60 * 60 * 1000); // 2h ago

    const activePending = {
      status: "pending_approval" as const,
      createdAt,
      autoApproveAt: new Date(createdAt.getTime() + AUTO_APPROVE_DELAY_MS),
    };

    expect(isAutoApproveExpired(activePending, now)).toBe(false);
    expect(getAutoApproveRemainingText(activePending, now)).toBe("Auto-approves in 22h");

    const expiredPending = {
      status: "pending_approval" as const,
      createdAt: new Date(now - AUTO_APPROVE_DELAY_MS - 60_000),
      autoApproveAt: new Date(now - 60_000),
    };

    expect(isAutoApproveExpired(expiredPending, now)).toBe(true);
    expect(getAutoApproveRemainingText(expiredPending, now)).toBe("Auto-approving shortly");
  });

  test("reminder cooldown tracks 6h window", () => {
    const now = 1_700_000_000_000;
    expect(getReminderCooldownRemainingMs({ lastRemindedAt: undefined }, now)).toBe(0);
    expect(
      getReminderCooldownRemainingMs({ lastRemindedAt: new Date(now - 2 * 60 * 60 * 1000) }, now)
    ).toBe(REMINDER_COOLDOWN_MS - 2 * 60 * 60 * 1000);
    expect(
      getReminderCooldownRemainingMs({ lastRemindedAt: new Date(now - REMINDER_COOLDOWN_MS - 1000) }, now)
    ).toBe(0);
  });

  test("calculatePendingSettlements aggregates only pending_approval settlements", () => {
    const summary = calculatePendingSettlements(
      [
        { status: "pending_approval", payerId: "m-payer", receiverId: "m-receiver", baseAmountMinor: 50000 },
        { status: "pending_approval", payerId: "m-payer", receiverId: "m-admin", baseAmountMinor: 25000 },
        { status: "active", payerId: "m-payer", receiverId: "m-receiver", baseAmountMinor: 100000 },
      ],
      ["m-payer", "m-receiver", "m-admin"]
    );

    expect(summary["m-payer"].outgoingMinor).toBe(75000);
    expect(summary["m-payer"].outgoingCount).toBe(2);
    expect(summary["m-receiver"].incomingMinor).toBe(50000);
    expect(summary["m-admin"].incomingMinor).toBe(25000);
  });
});
