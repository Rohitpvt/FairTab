/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useEffect } from "react";
import { Bell, UserPlus, Check, X, CheckCircle, XCircle, Smartphone, Settings, Send, HandCoins } from "lucide-react";
import { Link } from "react-router-dom";
import { PageContainer } from "../../components/layout/PageContainer";
import { EmptyState } from "../../components/feedback/FeedbackStates";
import { auth, db } from "../../infrastructure/firebase/firebase";
import { collection, query, orderBy, onSnapshot } from "firebase/firestore";
import { fairtabApi } from "../../infrastructure/api/fairtabApi";
import { settlementService } from "../../infrastructure/firebase/settlementService";
import { Button } from "../../components/ui/Button";
import { NotificationItemSkeleton } from "../../components/ui/Skeleton";
import { toast } from "sonner";
import { webNotificationService } from "../../infrastructure/notifications/webNotificationService";
import { formatCurrency } from "../../utils/format";

interface NotificationItem {
  id: string;
  type:
    | "join_request"
    | "join_request_approved"
    | "join_request_declined"
    | "settlement_approval_request"
    | "settlement_approved"
    | "settlement_rejected";
  status: "pending" | "approved" | "declined" | "cancelled" | "read";
  groupId: string;
  groupName: string;
  applicantUid?: string;
  applicantName?: string;
  requestedRole?: string;
  settlementId?: string;
  payerName?: string;
  receiverName?: string;
  amountMinor?: number;
  currency?: string;
  paymentReference?: string;
  rejectionReason?: string;
  actedByName?: string;
  createdAt?: unknown;
}

export const NotificationsPage: React.FC = () => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(() => !!auth.currentUser);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const currentUser = auth.currentUser;

  useEffect(() => {
    if (!currentUser) {
      return;
    }

    const q = query(
      collection(db, `users/${currentUser.uid}/notifications`),
      orderBy("createdAt", "desc")
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: NotificationItem[] = [];
        snapshot.forEach((doc) => {
          items.push({ id: doc.id, ...doc.data() } as NotificationItem);
        });
        setNotifications(items);
        setIsLoading(false);
      },
      (error) => {
        console.error("Error listening to notifications:", error);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [currentUser]);

  const handleApprove = async (notif: NotificationItem) => {
    if (!notif.applicantUid || processingId !== null) return;
    setProcessingId(`${notif.id}_approve`);
    const previousNotifications = notifications;
    setNotifications((prev) =>
      prev.map((item) => (item.id === notif.id ? { ...item, status: "approved" } : item))
    );
    try {
      const res: any = await fairtabApi.invitations.approveJoinRequest({
        groupId: notif.groupId,
        applicantUid: notif.applicantUid,
      });
      if (res && res.status === "cleared") {
        toast.info("Stale join request was already resolved and cleaned up.");
      } else {
        toast.success(`Approved ${notif.applicantName || "join request"}!`);
      }
    } catch (err: any) {
      setNotifications(previousNotifications);
      toast.error(err.message || "Failed to approve join request.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleDecline = async (notif: NotificationItem) => {
    if (!notif.applicantUid || processingId !== null) return;
    setProcessingId(`${notif.id}_decline`);
    const previousNotifications = notifications;
    setNotifications((prev) =>
      prev.map((item) => (item.id === notif.id ? { ...item, status: "declined" } : item))
    );
    try {
      const res: any = await fairtabApi.invitations.declineJoinRequest({
        groupId: notif.groupId,
        applicantUid: notif.applicantUid,
      });
      if (res && res.status === "cleared") {
        toast.info("Stale join request was already resolved and cleaned up.");
      } else {
        toast.success(`Declined ${notif.applicantName || "join request"}.`);
      }
    } catch (err: any) {
      setNotifications(previousNotifications);
      toast.error(err.message || "Failed to decline join request.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleSettlementResolution = async (
    notif: NotificationItem,
    action: "approve" | "reject"
  ) => {
    if (!notif.settlementId || processingId !== null) return;
    setProcessingId(`${notif.id}_${action}`);
    const previousNotifications = notifications;
    setNotifications((prev) =>
      prev.map((item) =>
        item.id === notif.id
          ? { ...item, status: action === "approve" ? "approved" : "declined" }
          : item
      )
    );
    try {
      const live = await settlementService.getSettlement(notif.groupId, notif.settlementId);
      if (!live) {
        setNotifications(previousNotifications);
        toast.info("Settlement record no longer exists.");
        return;
      }
      if (live.status !== "pending_approval") {
        setNotifications(previousNotifications);
        toast.info(`This settlement was already marked as ${live.status}.`);
        return;
      }
      const clientOperationId = `op-${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2)}`;
      const payload = {
        clientOperationId,
        groupId: notif.groupId,
        settlementId: notif.settlementId,
        expectedVersion: live.version,
        ...(action === "reject" ? { reason: "Payment not received" } : {}),
      };
      if (action === "approve") {
        await fairtabApi.settlements.approve(payload);
        toast.success("Settlement approved and balances updated!");
      } else {
        await fairtabApi.settlements.reject(payload);
        toast.success("Settlement request declined.");
      }
    } catch (err: any) {
      setNotifications(previousNotifications);
      toast.error(err.message || `Failed to ${action} settlement.`);
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <PageContainer
      title="Notifications"
      description="Manage join requests, approvals, and split-ledger activity."
    >
      <div className="flex flex-col gap-4 max-w-2xl mx-auto w-full mt-4">
        {/* Phone & Browser Push Notifications quick status card */}
        <div className="glass-standard border border-border-color/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-accent-indigo/15 text-accent-indigo dark:text-accent-cyan border border-accent-indigo/25 shrink-0">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-text-primary">
                Phone Screen & Push Notifications
              </h4>
              <p className="text-[11px] text-text-muted">
                Receive instant alerts for budget spikes, new expenses & payments
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                const perm = await webNotificationService.requestPermission();
                if (perm === "granted") {
                  await webNotificationService.sendTestNotification();
                  toast.success("Test notification sent to your phone screen!");
                } else if (perm === "denied") {
                  toast.error("Notification permission was denied in your browser settings.");
                }
              }}
              className="text-xs flex items-center gap-1.5"
            >
              <Send className="h-3 w-3 text-accent-cyan" />
              <span>Test Push</span>
            </Button>
            <Link to="/settings">
              <Button variant="ghost" size="sm" className="text-xs flex items-center gap-1.5">
                <Settings className="h-3 w-3" />
                <span>Configure</span>
              </Button>
            </Link>
          </div>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-3">
            <NotificationItemSkeleton />
            <NotificationItemSkeleton />
            <NotificationItemSkeleton />
          </div>
        ) : notifications.length === 0 ? (
          <EmptyState
            title="Clean Slate"
            description="You have no notifications or activity log items at the moment."
            icon={<Bell className="h-8 w-8 text-text-muted" />}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {notifications.map((notif) => {
              const isPending = notif.status === "pending";
              const isSettlementNotif = notif.type.startsWith("settlement_");

              return (
                <div
                  key={notif.id}
                  className="glass-elevated border border-border-color/30 rounded-2xl p-4 md:p-5 flex items-start gap-4 transition-all hover:border-border-color"
                >
                  <div className="p-2.5 bg-accent-cyan/10 rounded-xl text-accent-cyan shrink-0 mt-0.5">
                    {isSettlementNotif ? <HandCoins className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
                  </div>

                  <div className="flex-1 flex flex-col md:flex-row md:items-center justify-between gap-3 text-left">
                    <div>
                      {notif.type === "join_request" ? (
                        <>
                          <h4 className="text-sm font-bold text-text-primary">
                            Join Request: {notif.applicantName}
                          </h4>
                          <p className="text-xs text-text-secondary mt-1">
                            Wants to join <span className="font-semibold text-text-primary">"{notif.groupName}"</span> as a <span className="capitalize font-semibold text-accent-cyan">{notif.requestedRole}</span>.
                          </p>
                        </>
                      ) : notif.type === "join_request_approved" ? (
                        <>
                          <h4 className="text-sm font-bold text-text-primary">
                            Request Approved 🎉
                          </h4>
                          <p className="text-xs text-text-secondary mt-1">
                            Your request to join group <span className="font-semibold text-text-primary">"{notif.groupName}"</span> has been approved!
                          </p>
                        </>
                      ) : notif.type === "join_request_declined" ? (
                        <>
                          <h4 className="text-sm font-bold text-text-primary">
                            Request Declined
                          </h4>
                          <p className="text-xs text-text-secondary mt-1">
                            Your request to join group <span className="font-semibold text-text-primary">"{notif.groupName}"</span> was declined.
                          </p>
                        </>
                      ) : notif.type === "settlement_approval_request" ? (
                        <>
                          <h4 className="text-sm font-bold text-text-primary">
                            Settlement Approval Needed: {notif.payerName} → {notif.receiverName}
                          </h4>
                          <p className="text-xs text-text-secondary mt-1">
                            <span className="font-semibold text-text-primary">
                              {notif.amountMinor && notif.currency
                                ? formatCurrency(notif.amountMinor, notif.currency)
                                : "Repayment"}
                            </span>{" "}
                            in <span className="font-semibold text-text-primary">"{notif.groupName}"</span>.
                            {notif.paymentReference ? ` Ref: ${notif.paymentReference}` : ""}
                          </p>
                        </>
                      ) : notif.type === "settlement_approved" ? (
                        <>
                          <h4 className="text-sm font-bold text-text-primary">
                            Settlement Confirmed ✓
                          </h4>
                          <p className="text-xs text-text-secondary mt-1">
                            {notif.actedByName || notif.receiverName} confirmed{" "}
                            <span className="font-semibold text-text-primary">
                              {notif.amountMinor && notif.currency
                                ? formatCurrency(notif.amountMinor, notif.currency)
                                : "your repayment"}
                            </span>{" "}
                            in <span className="font-semibold text-text-primary">"{notif.groupName}"</span>.
                          </p>
                        </>
                      ) : (
                        <>
                          <h4 className="text-sm font-bold text-text-primary">
                            Settlement Declined
                          </h4>
                          <p className="text-xs text-text-secondary mt-1">
                            {notif.actedByName || notif.receiverName} declined your repayment request in{" "}
                            <span className="font-semibold text-text-primary">"{notif.groupName}"</span>
                            {notif.rejectionReason ? `: "${notif.rejectionReason}"` : "."}
                          </p>
                        </>
                      )}
                    </div>

                    {/* Actions */}
                    {notif.type === "join_request" && (
                      <div className="flex gap-2 shrink-0 self-end md:self-center">
                        {isPending ? (
                          <>
                            <Button
                              onClick={() => handleDecline(notif)}
                              variant="ghost"
                              className="px-3 py-1.5 h-8 text-xs text-danger hover:bg-danger/5 border border-border-color/30"
                              disabled={processingId !== null}
                            >
                              <X className="h-3.5 w-3.5 mr-1" /> Decline
                            </Button>
                            <Button
                              onClick={() => handleApprove(notif)}
                              variant="gradient"
                              className="px-3 py-1.5 h-8 text-xs"
                              disabled={processingId !== null}
                            >
                              <Check className="h-3.5 w-3.5 mr-1" /> Approve
                            </Button>
                          </>
                        ) : (
                          <span className="flex items-center gap-1 text-xs text-text-muted">
                            {notif.status === "approved" ? (
                              <>
                                <CheckCircle className="h-3.5 w-3.5 text-success" /> Approved
                              </>
                            ) : (
                              <>
                                <XCircle className="h-3.5 w-3.5 text-danger" /> Declined
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    )}

                    {notif.type === "settlement_approval_request" && (
                      <div className="flex gap-2 shrink-0 self-end md:self-center">
                        {isPending ? (
                          <>
                            <Button
                              onClick={() => handleSettlementResolution(notif, "reject")}
                              variant="ghost"
                              className="px-3 py-1.5 h-8 text-xs text-danger hover:bg-danger/5 border border-border-color/30"
                              disabled={processingId !== null}
                            >
                              <X className="h-3.5 w-3.5 mr-1" /> Reject
                            </Button>
                            <Button
                              onClick={() => handleSettlementResolution(notif, "approve")}
                              variant="gradient"
                              className="px-3 py-1.5 h-8 text-xs"
                              disabled={processingId !== null}
                            >
                              <Check className="h-3.5 w-3.5 mr-1" /> Approve
                            </Button>
                          </>
                        ) : (
                          <Link
                            to={`/groups/${notif.groupId}/settlements/${notif.settlementId}`}
                            className="flex items-center gap-1 text-xs text-text-muted hover:text-text-primary"
                          >
                            {notif.status === "approved" ? (
                              <>
                                <CheckCircle className="h-3.5 w-3.5 text-success" /> Approved
                              </>
                            ) : notif.status === "cancelled" ? (
                              <span>Cancelled</span>
                            ) : (
                              <>
                                <XCircle className="h-3.5 w-3.5 text-danger" /> Declined
                              </>
                            )}
                          </Link>
                        )}
                      </div>
                    )}

                    {(notif.type === "settlement_approved" || notif.type === "settlement_rejected") && notif.settlementId && (
                      <Link
                        to={`/groups/${notif.groupId}/settlements/${notif.settlementId}`}
                        className="text-xs text-accent-cyan hover:underline shrink-0 self-end md:self-center"
                      >
                        View Record
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageContainer>
  );
};

export default NotificationsPage;
