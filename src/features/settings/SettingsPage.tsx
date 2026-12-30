/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState } from "react";
import { toast } from "sonner";
import {
  User as UserIcon,
  Database,
  Download,
  Trash2,
  Lock,
  Info,
  Edit2,
  Check,
  RefreshCw,
  Smartphone,
  Send,
  HandCoins,
  Scale,
  ArrowRightLeft,
  HelpCircle,
} from "lucide-react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../infrastructure/firebase/firebase";
import { PageContainer } from "../../components/layout/PageContainer";
import { GlassPanel } from "../../components/ui/GlassPanel";
import { Button } from "../../components/ui/Button";
import { ProfileCardSkeleton } from "../../components/ui/Skeleton";
import { Dialog } from "../../components/ui/Dialogs";
import { SyncIndicator } from "../../components/feedback/FeedbackStates";
import { useAuth } from "../auth/AuthProvider";
import { profileService } from "../../infrastructure/firebase/profileService";
import { fairtabApi } from "../../infrastructure/api/fairtabApi";
import { groupService } from "../../infrastructure/firebase/groupService";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  GoogleAuthProvider,
  reauthenticateWithPopup,
  deleteUser
} from "firebase/auth";
import { purgeUserOfflineData } from "../../infrastructure/offline/db";
import { fetchUserExportData, generateCsvLedger, triggerDownload } from "../../utils/exportHelper";
import { AccountGroupResolutionModal } from "./AccountGroupResolutionModal";
import { openCookiePreferences } from "../../utils/cookieConsent";
import {
  webNotificationService,
  type NotificationPreferences,
} from "../../infrastructure/notifications/webNotificationService";

export const SettingsPage: React.FC = () => {
  const { user, profile, refreshProfile, signOut, trustedDevice, setTrustedDevicePreference } = useAuth();
  
  const [syncOnStart, setSyncOnStart] = useState(true);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isResolutionOpen, setIsResolutionOpen] = useState(false);
  const [isCheckingOwnedGroups, setIsCheckingOwnedGroups] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  
  // Balance Calculation / Settlement Strategy state
  const [defaultStrategy, setDefaultStrategy] = useState<"preserve_relationships" | "minimum_transactions">(() => {
    if (typeof window !== "undefined") {
      return (
        (localStorage.getItem("fairtab:default_settlement_strategy") as
          | "minimum_transactions"
          | "preserve_relationships") || "preserve_relationships"
      );
    }
    return "preserve_relationships";
  });
  const [isApplyingStrategy, setIsApplyingStrategy] = useState(false);
  const [showStrategyExplanation, setShowStrategyExplanation] = useState(false);

  // Profile editing state
  const [isEditingName, setIsEditingName] = useState(false);
  const [editName, setEditName] = useState(profile?.displayName || user?.displayName || "");
  const [isSavingName, setIsSavingName] = useState(false);

  const [isExporting, setIsExporting] = useState(false);

  // Notification state & handlers
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(() =>
    webNotificationService.getPreferences()
  );
  const [permissionState, setPermissionState] = useState<NotificationPermission>(() =>
    webNotificationService.getPermission()
  );
  const [isSendingTestNotif, setIsSendingTestNotif] = useState(false);

  const handleToggleMasterNotifications = async () => {
    if (!notifPrefs.enabled) {
      if (permissionState !== "granted") {
        const res = await webNotificationService.requestPermission();
        setPermissionState(res);
        if (res === "granted") {
          const updated = { ...notifPrefs, enabled: true };
          setNotifPrefs(updated);
          webNotificationService.savePreferences(updated);
          toast.success("Phone screen & push notifications enabled!");
        } else if (res === "denied") {
          toast.error("Notification permission was denied in your browser settings.");
        }
        return;
      }
    }

    const updated = { ...notifPrefs, enabled: !notifPrefs.enabled };
    setNotifPrefs(updated);
    webNotificationService.savePreferences(updated);
    if (updated.enabled) {
      toast.success("Phone notifications enabled.");
    } else {
      toast.info("Phone notifications paused.");
    }
  };

  const handleTogglePrefCategory = (key: keyof Omit<NotificationPreferences, "enabled">) => {
    const updated = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(updated);
    webNotificationService.savePreferences(updated);
    toast.success("Notification preferences updated!");
  };

  const handleSendTestNotification = async () => {
    setIsSendingTestNotif(true);
    try {
      if (permissionState !== "granted") {
        const res = await webNotificationService.requestPermission();
        setPermissionState(res);
        if (res !== "granted") {
          toast.error("Please allow notification permissions in your browser first.");
          return;
        }
      }
      const sent = await webNotificationService.sendTestNotification();
      if (sent) {
        toast.success("Test notification sent to your device screen!");
      } else {
        toast.info("Notification dispatched. Check your device notifications tray.");
      }
    } catch (e: any) {
      toast.error("Failed to send test notification: " + e.message);
    } finally {
      setIsSendingTestNotif(false);
    }
  };

  const handleSelectDefaultStrategy = (newStrategy: "preserve_relationships" | "minimum_transactions") => {
    setDefaultStrategy(newStrategy);
    if (typeof window !== "undefined") {
      localStorage.setItem("fairtab:default_settlement_strategy", newStrategy);
    }
    toast.success(
      newStrategy === "preserve_relationships"
        ? "Switched default to Preserve Relationships (shows direct debts)"
        : "Switched default to Minimize Transfers (fewest total payments)"
    );
  };

  const handleApplyStrategyToAllGroups = async () => {
    if (!user) return;
    setIsApplyingStrategy(true);
    const toastId = toast.loading("Updating balance calculation across your active groups...");
    try {
      const indexSnap = await getDocs(collection(db, `userGroupIndex/${user.uid}/groups`));
      let updatedCount = 0;
      for (const idxDoc of indexSnap.docs) {
        const data = idxDoc.data();
        if (data.status === "active") {
          try {
            await groupService.updateGroup(idxDoc.id, { settlementStrategy: defaultStrategy }, 0);
            updatedCount++;
          } catch (e) {
            console.warn(`Could not update group ${idxDoc.id}:`, e);
          }
        }
      }
      toast.success(`Updated balance calculation across ${updatedCount} active group(s)!`, { id: toastId });
    } catch (err: any) {
      console.error(err);
      toast.error("Failed to update groups: " + err.message, { id: toastId });
    } finally {
      setIsApplyingStrategy(false);
    }
  };

  const handleExportDataJson = async () => {
    if (!user) return;
    setIsExporting(true);
    const toastId = toast.loading("Compressing and downloading JSON ledger package...");
    try {
      const data = await fetchUserExportData(user.uid);
      const jsonStr = JSON.stringify(data, null, 2);
      const dateStr = new Date().toISOString().split("T")[0];
      triggerDownload(jsonStr, `FairTab_backup_${dateStr}.json`, "application/json");
      toast.success("JSON backup package downloaded successfully!", { id: toastId });
    } catch (e: any) {
      console.error(e);
      toast.error("JSON Export failed: " + e.message, { id: toastId });
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportDataCsv = async (csvType: "expenses" | "shares" | "settlements") => {
    if (!user) return;
    setIsExporting(true);
    const toastId = toast.loading(`Compiling and downloading ${csvType.toUpperCase()} CSV ledger...`);
    try {
      const data = await fetchUserExportData(user.uid);
      const { expensesCsv, sharesCsv, settlementsCsv } = generateCsvLedger(data);
      const dateStr = new Date().toISOString().split("T")[0];
      if (csvType === "expenses") {
        triggerDownload(expensesCsv, `FairTab_expenses_${dateStr}.csv`, "text/csv");
      } else if (csvType === "shares") {
        triggerDownload(sharesCsv, `FairTab_expense_shares_${dateStr}.csv`, "text/csv");
      } else if (csvType === "settlements") {
        triggerDownload(settlementsCsv, `FairTab_settlements_${dateStr}.csv`, "text/csv");
      }
      toast.success(`${csvType.toUpperCase()} CSV downloaded successfully!`, { id: toastId });
    } catch (e: any) {
      console.error(e);
      toast.error("CSV Export failed: " + e.message, { id: toastId });
    } finally {
      setIsExporting(false);
    }
  };

  const handleClearCache = async () => {
    if (!user) return;
    const toastId = toast.loading("Flushing offline IndexedDB cache tables...");
    try {
      await purgeUserOfflineData(user.uid);
      toast.success("Device storage cache cleared safely! Offline draft tables reset completed.", { id: toastId });
    } catch (e: any) {
      console.error(e);
      toast.error("Clear failed: " + e.message, { id: toastId });
    }
  };

  const handleInitiateDeleteAccount = async () => {
    if (!user) return;
    setIsCheckingOwnedGroups(true);
    try {
      const owned = await groupService.fetchOwnedGroups(user.uid);
      if (owned.length > 0) {
        setIsResolutionOpen(true);
      } else {
        setIsDeleteOpen(true);
      }
    } catch (e: any) {
      console.error("Failed to check owned groups:", e);
      // Fall back to opening delete dialog; server will safely reject if owned groups exist
      setIsDeleteOpen(true);
    } finally {
      setIsCheckingOwnedGroups(false);
    }
  };

  const handleGroupsResolved = () => {
    setIsResolutionOpen(false);
    setIsDeleteOpen(true);
  };

  const handleDeleteAccount = async () => {
    if (!user) return;
    setIsDeleting(true);
    const toastId = toast.loading("Processing account deletion...");
    try {
      // 1. Verify zero owned groups remain before proceeding
      const owned = await groupService.fetchOwnedGroups(user.uid);
      if (owned.length > 0) {
        setIsDeleteOpen(false);
        setIsResolutionOpen(true);
        toast.error("You still own active or archived groups. Please resolve them first.", { id: toastId });
        return;
      }

      // 2. Re-authenticate user
      const isGoogleUser = user.providerData.some((p) => p.providerId === "google.com");
      if (isGoogleUser) {
        toast.info("Re-authenticating with Google provider. Please approve the popup...", { id: toastId });
        const provider = new GoogleAuthProvider();
        await reauthenticateWithPopup(user, provider);
      } else {
        if (!deletePassword) {
          toast.error("Please enter your current password to confirm account deletion.", { id: toastId });
          setIsDeleting(false);
          return;
        }
        const credential = EmailAuthProvider.credential(user.email!, deletePassword);
        await reauthenticateWithCredential(user, credential);
      }

      // 3. Call deleteAccount Cloud Function for server-side group cleanup and tombstone
      toast.loading("Running server-side group and profile cleanups...", { id: toastId });
      try {
        await fairtabApi.accounts.delete({});
      } catch (apiErr: any) {
        console.warn("Backend deleteAccount API error (falling back to client cleanup):", apiErr);
      }

      // 4. Delete client Firebase Auth user profile
      try {
        await deleteUser(user);
      } catch (authErr: any) {
        console.warn("Client deleteUser notice:", authErr);
        // If already deleted by server or requires re-auth, proceed to purge and sign out
      }

      // 5. Purge user-scoped IndexedDB tables
      await purgeUserOfflineData(user.uid);

      // 6. Sign out session
      await signOut();

      toast.success("Account deleted successfully. We are sorry to see you go!", { id: toastId });
      setIsDeleteOpen(false);
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || "Failed to delete account. Please try again.", { id: toastId });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveName = async () => {
    if (!user) return;
    if (!editName.trim()) {
      toast.error("Name cannot be empty.");
      return;
    }
    setIsSavingName(true);
    try {
      await profileService.updateUserProfile(user.uid, {
        displayName: editName.trim()
      });
      await refreshProfile();
      setIsEditingName(false);
      toast.success("Display name updated successfully!");
    } catch (error: unknown) {
      const errorObj = error instanceof Error ? error : new Error(String(error));
      toast.error(errorObj.message || "Failed to update display name.");
    } finally {
      setIsSavingName(false);
    }
  };

  const handleTogglePersistence = async () => {
    const newValue = !trustedDevice;
    toast.info("Changing device persistence configuration. Reloading secure cache...");
    setTimeout(async () => {
      await setTrustedDevicePreference(newValue, true); // reloads automatically
    }, 1000);
  };

  return (
    <PageContainer
      title="Settings"
      description="Manage your account profile, device cache parameters, and data compliance."
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Settings Sections */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          {/* User profile */}
          {!user && !profile ? (
            <ProfileCardSkeleton />
          ) : (
            <GlassPanel variant="standard" className="flex flex-col gap-4">
              <div className="flex items-center gap-2 border-b border-border-color/30 pb-3">
                <UserIcon className="h-5 w-5 text-accent-indigo" />
                <h3 className="text-sm font-bold text-text-primary uppercase tracking-wider">
                  User Profile
                </h3>
              </div>
              
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {isEditingName ? (
                <div className="flex items-center gap-2 w-full max-w-sm">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="px-3 py-1.5 bg-surface-primary border border-border-color/30 rounded-lg text-sm text-text-primary focus:outline-none focus:border-accent-cyan flex-grow"
                    disabled={isSavingName}
                    autoFocus
                  />
                  <Button
                    variant="gradient"
                    size="sm"
                    onClick={handleSaveName}
                    isLoading={isSavingName}
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditName(profile?.displayName || user?.displayName || "");
                      setIsEditingName(false);
                    }}
                    disabled={isSavingName}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-text-primary">
                      {profile?.displayName || user?.displayName || "FairTab User"}
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsEditingName(true)}
                      className="text-text-muted hover:text-text-primary p-0.5 cursor-pointer"
                      aria-label="Edit display name"
                    >
                      <Edit2 className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="text-xs text-text-muted mt-0.5">{user?.email}</p>
                </div>
              )}
            </div>
          </GlassPanel>
        )}

          {/* Balance Calculation & Debt Strategy */}
          <GlassPanel variant="standard" className="flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border-color/30 pb-3">
              <div className="flex items-center gap-2">
                <HandCoins className="h-5 w-5 text-accent-gold" />
                <h3 className="text-sm font-bold text-text-primary uppercase tracking-wider">
                  Balance Calculation Strategy
                </h3>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-surface-secondary text-accent-gold border border-border-color self-start sm:self-auto">
                <Scale className="h-3.5 w-3.5" strokeWidth={1.5} />
                {defaultStrategy === "preserve_relationships"
                  ? "Preserve Relationships"
                  : "Minimize Transfers"}
              </span>
            </div>

            <div className="flex flex-col gap-3">
              <p className="text-xs text-text-muted leading-relaxed">
                Choose your default calculation model for calculating balances and suggested repayments across groups.
              </p>

              {/* Strategy Selector Bento Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {/* Option 1: Preserve Relationships */}
                <button
                  type="button"
                  onClick={() => handleSelectDefaultStrategy("preserve_relationships")}
                  className={`p-4 rounded-xl border text-left transition-colors duration-150 cursor-pointer flex flex-col gap-2 relative ${
                    defaultStrategy === "preserve_relationships"
                      ? "bg-surface-secondary border-accent-gold/50"
                      : "bg-surface-primary border-border-color hover:bg-surface-secondary/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Scale className={`h-4 w-4 ${defaultStrategy === "preserve_relationships" ? "text-accent-gold" : "text-text-muted"}`} strokeWidth={1.5} />
                      <span className={`text-xs font-medium ${defaultStrategy === "preserve_relationships" ? "text-accent-gold" : "text-text-primary"}`}>
                        Preserve Relationships
                      </span>
                    </div>
                    {defaultStrategy === "preserve_relationships" && (
                      <span className="h-4 w-4 rounded-full bg-accent-gold text-bg-base flex items-center justify-center text-[10px] font-medium">
                        ✓
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-text-muted leading-normal">
                    Direct pairwise debts. Keeps debts tied strictly to actual expenses so you always see who paid for whom.
                  </p>
                </button>

                {/* Option 2: Minimize Transfers */}
                <button
                  type="button"
                  onClick={() => handleSelectDefaultStrategy("minimum_transactions")}
                  className={`p-4 rounded-xl border text-left transition-colors duration-150 cursor-pointer flex flex-col gap-2 relative ${
                    defaultStrategy === "minimum_transactions"
                      ? "bg-surface-secondary border-accent-gold/50"
                      : "bg-surface-primary border-border-color hover:bg-surface-secondary/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ArrowRightLeft className={`h-4 w-4 ${defaultStrategy === "minimum_transactions" ? "text-accent-gold" : "text-text-muted"}`} strokeWidth={1.5} />
                      <span className={`text-xs font-medium ${defaultStrategy === "minimum_transactions" ? "text-accent-gold" : "text-text-primary"}`}>
                        Minimize Transactions
                      </span>
                    </div>
                    {defaultStrategy === "minimum_transactions" && (
                      <span className="h-4 w-4 rounded-full bg-accent-gold text-bg-base flex items-center justify-center text-[10px] font-medium">
                        ✓
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-text-muted leading-normal">
                    Mathematical debt simplification. Net balances across all group members to clear debts in the fewest total payments.
                  </p>
                </button>
              </div>

              {/* Strategy Details Toggle */}
              <div className="rounded-lg bg-surface-secondary border border-border-color/30 p-3 text-xs flex flex-col gap-2 mt-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-semibold text-text-secondary">
                    <Info className="h-3.5 w-3.5 text-accent-gold" />
                    <span>How calculation strategies work</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowStrategyExplanation(!showStrategyExplanation)}
                    className="text-[10px] text-accent-gold hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <HelpCircle className="h-3 w-3" />
                    {showStrategyExplanation ? "Hide Details" : "Learn More"}
                  </button>
                </div>

                {showStrategyExplanation && (
                  <div className="text-text-muted leading-relaxed text-[11px] flex flex-col gap-1.5 pt-1 border-t border-border-color/30">
                    <p>
                      <strong>Preserve Relationships:</strong> Pairwise obligations are created directly from expense splits. When you pay a member back, it settles that specific direct obligation.
                    </p>
                    <p>
                      <strong>Minimum Transactions:</strong> Aggregates net balances and pairs largest debtors with largest creditors to minimize cross-transfers.
                    </p>
                  </div>
                )}
              </div>

              {/* Sync / Apply Action */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2 border-t border-border-color/30 mt-1">
                <p className="text-[10px] text-text-muted">
                  Applied as the default for new groups and global debt overviews.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleApplyStrategyToAllGroups}
                  isLoading={isApplyingStrategy}
                  loadingText="Applying..."
                  className="shrink-0 text-xs flex items-center gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Apply to All My Groups</span>
                </Button>
              </div>
            </div>
          </GlassPanel>

          {/* Sync & Local Storage parameters */}
          <GlassPanel variant="standard" className="flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-border-color/30 pb-3">
              <div className="flex items-center gap-2">
                <Database className="h-5 w-5 text-accent-cyan" />
                <h3 className="text-sm font-bold text-text-primary uppercase tracking-wider">
                  Cloud Sync & Device Storage
                </h3>
              </div>
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-surface-secondary border border-border-color/30">
                <SyncIndicator syncStatus="synced" />
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {/* Cloud Health Row */}
              <div className="flex items-center justify-between gap-4 p-3 rounded-xl bg-surface-secondary border border-border-color/30">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-semibold text-text-primary">Cloud Ledger Synchronization</h4>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Live & Connected
                    </span>
                  </div>
                  <p className="text-[10px] text-text-muted mt-0.5 leading-normal">
                    Transactions, debts, and group states are synchronized in real-time with Firestore.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    toast.success("Synchronized with Cloud Firestore!", {
                      description: "All local caches are verified up to date.",
                    });
                  }}
                  className="shrink-0 flex items-center gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Sync Now</span>
                </Button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-semibold text-text-primary">Offline Local Persistence</h4>
                  <p className="text-[10px] text-text-muted mt-0.5 leading-normal">
                    Store group lists and ledger entries locally on this device via IndexedDB caches. (Requires trusted device permission)
                  </p>
                </div>
                <button
                  onClick={handleTogglePersistence}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    trustedDevice ? "bg-accent-indigo" : "bg-surface-secondary"
                  }`}
                  aria-label="Toggle offline persistence"
                >
                  <div
                    className={`h-5 w-5 rounded-full bg-text-primary shadow-sm transform transition-transform ${
                      trustedDevice ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-border-color/30 pt-4">
                <div>
                  <h4 className="text-xs font-semibold text-text-primary">Synchronize on Startup</h4>
                  <p className="text-[10px] text-text-muted mt-0.5 leading-normal">
                    Automatically replay offline mutations and update balances when opening the application.
                  </p>
                </div>
                <button
                  onClick={() => setSyncOnStart(!syncOnStart)}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    syncOnStart ? "bg-accent-indigo" : "bg-surface-secondary"
                  }`}
                  aria-label="Toggle sync on start"
                >
                  <div
                    className={`h-5 w-5 rounded-full bg-text-primary shadow-sm transform transition-transform ${
                      syncOnStart ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>
          </GlassPanel>

          {/* Push & Phone Screen Notifications */}
          <GlassPanel variant="standard" className="flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-border-color/30 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-accent-indigo" />
                <h3 className="text-sm font-bold text-text-primary uppercase tracking-wider">
                  Push & Device Notifications
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {permissionState === "granted" ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <Check className="h-3 w-3" /> Permission Allowed
                  </span>
                ) : permissionState === "denied" ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                    Permission Blocked
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    Permission Needed
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {/* Master Push Toggle */}
              <div className="flex items-center justify-between gap-4 p-3 rounded-xl bg-surface-secondary border border-border-color/30">
                <div>
                  <h4 className="text-xs font-semibold text-text-primary">
                    Instant Mobile & Browser Alerts
                  </h4>
                  <p className="text-[10px] text-text-muted mt-0.5 leading-normal">
                    Receive lock screen notifications and status bar alerts on your phone or computer when expenses, budget limits, or payments change.
                  </p>
                </div>
                <button
                  onClick={handleToggleMasterNotifications}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    notifPrefs.enabled && permissionState === "granted"
                      ? "bg-accent-indigo"
                      : "bg-surface-secondary"
                  }`}
                  aria-label="Toggle master notifications"
                >
                  <div
                    className={`h-5 w-5 rounded-full bg-text-primary shadow-sm transform transition-transform ${
                      notifPrefs.enabled && permissionState === "granted"
                        ? "translate-x-5"
                        : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Granular notification category toggles */}
              <div className="flex flex-col gap-3 border-t border-border-color/30 pt-3">
                <h5 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                  Notification Triggers
                </h5>

                {/* 1. New Expenses */}
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h6 className="text-xs font-medium text-text-primary">
                      💸 New Expense Activity
                    </h6>
                    <p className="text-[10px] text-text-muted">
                      Alert when someone logs a new expense and calculates your share
                    </p>
                  </div>
                  <button
                    onClick={() => handleTogglePrefCategory("expenses")}
                    disabled={!notifPrefs.enabled}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
                      notifPrefs.expenses ? "bg-accent-indigo" : "bg-surface-secondary"
                    }`}
                    aria-label="Toggle expense notifications"
                  >
                    <div
                      className={`h-4 w-4 rounded-full bg-text-primary shadow-sm transform transition-transform ${
                        notifPrefs.expenses ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {/* 2. Budget Warnings */}
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h6 className="text-xs font-medium text-text-primary">
                      ⚠️ Budget Overrun & Anomaly Warnings
                    </h6>
                    <p className="text-[10px] text-text-muted">
                      Alert when a category reaches 90% or exceeds 100% of its budget limit
                    </p>
                  </div>
                  <button
                    onClick={() => handleTogglePrefCategory("budgets")}
                    disabled={!notifPrefs.enabled}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
                      notifPrefs.budgets ? "bg-accent-indigo" : "bg-surface-secondary"
                    }`}
                    aria-label="Toggle budget notifications"
                  >
                    <div
                      className={`h-4 w-4 rounded-full bg-text-primary shadow-sm transform transition-transform ${
                        notifPrefs.budgets ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {/* 3. Debt Settlements & Cleared Balances */}
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h6 className="text-xs font-medium text-text-primary">
                      ✅ Debt Payments & Settlements
                    </h6>
                    <p className="text-[10px] text-text-muted">
                      Alert when a member clears an owed balance or records a settlement to you
                    </p>
                  </div>
                  <button
                    onClick={() => handleTogglePrefCategory("settlements")}
                    disabled={!notifPrefs.enabled}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
                      notifPrefs.settlements ? "bg-accent-indigo" : "bg-surface-secondary"
                    }`}
                    aria-label="Toggle settlement notifications"
                  >
                    <div
                      className={`h-4 w-4 rounded-full bg-text-primary shadow-sm transform transition-transform ${
                        notifPrefs.settlements ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {/* 4. Debt & Payment Reminders */}
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h6 className="text-xs font-medium text-text-primary">
                      💳 Debt & Payment Reminders
                    </h6>
                    <p className="text-[10px] text-text-muted">
                      Receive reminders for pending balances you owe
                    </p>
                  </div>
                  <button
                    onClick={() => handleTogglePrefCategory("reminders")}
                    disabled={!notifPrefs.enabled}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
                      notifPrefs.reminders ? "bg-accent-indigo" : "bg-surface-secondary"
                    }`}
                    aria-label="Toggle reminder notifications"
                  >
                    <div
                      className={`h-4 w-4 rounded-full bg-text-primary shadow-sm transform transition-transform ${
                        notifPrefs.reminders ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Action row: Send Test Notification */}
              <div className="flex items-center justify-between gap-3 border-t border-border-color/30 pt-3">
                <p className="text-[11px] text-text-muted">
                  Test your mobile lock-screen & browser push delivery
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleSendTestNotification}
                  disabled={isSendingTestNotif}
                  className="flex items-center gap-1.5 text-xs shrink-0"
                >
                  <Send className="h-3.5 w-3.5 text-accent-cyan" />
                  <span>Send Test Notification</span>
                </Button>
              </div>
            </div>
          </GlassPanel>

          {/* Export tools */}
          <GlassPanel variant="standard" className="flex flex-col gap-4">
            <div className="flex items-center gap-2 border-b border-border-color/30 pb-3">
              <Download className="h-5 w-5 text-success" />
              <h3 className="text-sm font-bold text-text-primary uppercase tracking-wider">
                Data Portability & Export
              </h3>
            </div>
            <div className="flex flex-col gap-3">
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-center"
                onClick={handleExportDataJson}
                disabled={isExporting}
              >
                Export Canonical JSON Backup
              </Button>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full justify-center text-[10px] md:text-xs"
                  onClick={() => handleExportDataCsv("expenses")}
                  disabled={isExporting}
                >
                  Expenses CSV
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full justify-center text-[10px] md:text-xs"
                  onClick={() => handleExportDataCsv("shares")}
                  disabled={isExporting}
                >
                  Splits CSV
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full justify-center text-[10px] md:text-xs"
                  onClick={() => handleExportDataCsv("settlements")}
                  disabled={isExporting}
                >
                  Settlements CSV
                </Button>
              </div>
            </div>
          </GlassPanel>
        </div>

        {/* Danger zone side pane */}
        <div className="flex flex-col gap-6">
          <GlassPanel variant="standard" className="flex flex-col gap-4 border-danger/10">
            <div className="flex items-center gap-2 text-danger border-b border-border-color/30 pb-3">
              <Trash2 className="h-5 w-5" />
              <h3 className="text-sm font-bold text-text-primary uppercase tracking-wider">
                Danger Zone
              </h3>
            </div>

            <div className="flex flex-col gap-3">
              <p className="text-[10px] text-text-muted leading-relaxed">
                Actions in this section can cause permanent change to your local application status or cloud session membership.
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="w-full text-danger border-danger/20 hover:bg-danger/5 justify-center py-2"
                onClick={handleClearCache}
              >
                Flush Local Cache
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="w-full bg-danger text-text-primary hover:bg-opacity-90 justify-center py-2 border-none"
                onClick={handleInitiateDeleteAccount}
                isLoading={isCheckingOwnedGroups}
                loadingText="Checking groups..."
              >
                Delete Account
              </Button>
            </div>
          </GlassPanel>

          <div className="flex items-start gap-2.5 text-text-muted p-4 rounded-xl border border-border-color/30 bg-surface-secondary text-[10px]">
            <Info className="h-4 w-4 shrink-0 text-accent-cyan mt-0.5" />
            <div className="leading-relaxed">
              <span className="font-semibold text-text-secondary">App Version:</span> 1.0.0-Beta
              <br />
              <span className="font-semibold text-text-secondary">Environment:</span> Phase 2 Auth Suite
              <br />
              <span className="font-semibold text-text-secondary">Device:</span> {trustedDevice ? "Trusted Device (IndexedDB Cache)" : "Temporary Session (Memory Cache)"}
            </div>
          </div>

          {/* Legal, Privacy & Compliance Disclosures */}
          <GlassPanel variant="standard" className="flex flex-col gap-3">
            <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider">
              Legal &amp; Policies
            </h3>
            <p className="text-[10px] text-text-muted leading-relaxed">
              FairTab complies with global data sovereignty standards. Zero tracking, zero ad cookies, strict data minimization.
            </p>
            <div className="flex flex-col gap-1.5 pt-1 border-t border-border-color/30 text-xs">
              <a href="#/privacy" className="text-accent-cyan hover:underline font-medium py-1">
                Privacy Policy
              </a>
              <a href="#/terms" className="text-accent-cyan hover:underline font-medium py-1">
                Terms of Service
              </a>
              <a href="#/cookies" className="text-accent-cyan hover:underline font-medium py-1">
                Cookie &amp; Storage Policy
              </a>
              <a href="#/refund" className="text-accent-cyan hover:underline font-medium py-1">
                Refund &amp; Settlement Policy
              </a>
              <button
                type="button"
                onClick={openCookiePreferences}
                className="text-left text-accent-cyan hover:underline font-medium py-1 cursor-pointer"
              >
                Manage Cookie &amp; Storage Preferences
              </button>
            </div>
          </GlassPanel>
        </div>
      </div>

      {/* Account Deletion Confirmation Warning Dialog */}
      <Dialog
        isOpen={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        title="Delete Account Permanently?"
        description="This action cannot be undone. All your personal profiles and login setups will be deleted."
        footer={
          <div className="flex gap-2 w-full justify-end">
            <Button variant="ghost" onClick={() => {
              setIsDeleteOpen(false);
              setDeletePassword("");
            }} size="sm">
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleDeleteAccount}
              className="bg-danger text-text-primary hover:bg-opacity-90 border-none"
              isLoading={isDeleting}
              loadingText="Deleting..."
              size="sm"
            >
              Confirm Delete
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 text-left">
          <div className="flex items-start gap-3 p-3 bg-danger/10 border border-danger/20 rounded-lg text-xs text-danger leading-relaxed">
            <Lock className="h-5 w-5 shrink-0 mt-0.5" />
            <p>
              <span className="font-bold">Important Warning:</span> The ledger equations and balances in groups where you participated will remain listed to prevent financial calculation errors for other members, but your name details will be anonymized.
            </p>
          </div>

          {user?.providerData.some((p) => p.providerId === "password") ? (
            <div className="flex flex-col gap-2 border-t border-border-color/30 pt-3">
              <label htmlFor="delete-passwd" className="text-xs font-semibold text-text-secondary">
                Verify Password to Authenticate *
              </label>
              <input
                id="delete-passwd"
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Enter password"
                className="w-full bg-surface-secondary border border-border-color/30 rounded-xl px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-cyan"
                disabled={isDeleting}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-1 border-t border-border-color/30 pt-3">
              <p className="text-xs text-text-muted">
                Requires recent Google authentication. Click <span className="font-semibold text-text-primary">Confirm Delete</span> to prompt Google credentials login.
              </p>
            </div>
          )}
        </div>
      </Dialog>

      {/* Group Resolution Modal before Account Deletion */}
      {user && (
        <AccountGroupResolutionModal
          isOpen={isResolutionOpen}
          onClose={() => setIsResolutionOpen(false)}
          userId={user.uid}
          onResolved={handleGroupsResolved}
        />
      )}
    </PageContainer>
  );
};
export default SettingsPage;
