import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp
} from "firebase/firestore";
import { db } from "./firebase";

export interface UserProfile {
  uid: string;
  displayName: string;
  displayNameLower: string;
  email: string;
  photoURL?: string;
  defaultCurrency: string;
  locale: string;
  timeZone: string;
  onboardingCompleted: boolean;
  accountStatus: "active";
  createdAt: unknown;
  createdBy: string;
  updatedAt: unknown;
  updatedBy: string;
  version: number;
  schemaVersion: number;
}

const PROFILE_CACHE_VERSION = 1;
const PROFILE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes in-memory TTL

interface CachedProfileEntry {
  version: number;
  profile: UserProfile | null;
  fetchedAt: number;
}

const profileMemoryCache = new Map<string, CachedProfileEntry>();
const inFlightProfileFetches = new Map<string, Promise<UserProfile | null>>();

export const profileService = {
  /**
   * Fetches user profile from Firestore by UID with in-memory TTL cache + deduplication.
   */
  async getUserProfile(uid: string): Promise<UserProfile | null> {
    const cached = profileMemoryCache.get(uid);
    const now = Date.now();
    if (cached && cached.version === PROFILE_CACHE_VERSION) {
      if (now - cached.fetchedAt < PROFILE_CACHE_TTL_MS) {
        return cached.profile;
      }
      // Stale-while-revalidate in background
      if (!inFlightProfileFetches.has(uid)) {
        void this.refreshUserProfileCache(uid);
      }
      return cached.profile;
    }

    return this.refreshUserProfileCache(uid);
  },

  async refreshUserProfileCache(uid: string): Promise<UserProfile | null> {
    const existingFlight = inFlightProfileFetches.get(uid);
    if (existingFlight) return existingFlight;

    const promise = (async () => {
      try {
        const docRef = doc(db, "users", uid);
        const docSnap = await getDoc(docRef);
        const profile = docSnap.exists() ? (docSnap.data() as UserProfile) : null;
        profileMemoryCache.set(uid, {
          version: PROFILE_CACHE_VERSION,
          profile,
          fetchedAt: Date.now(),
        });
        return profile;
      } finally {
        inFlightProfileFetches.delete(uid);
      }
    })();

    inFlightProfileFetches.set(uid, promise);
    return promise;
  },

  /**
   * Idempotently bootstraps a new user profile on sign-up / first Google login.
   * Ensures existing profiles are never overwritten.
   */
  async createUserProfile(uid: string, email: string, displayName: string, photoURL?: string): Promise<void> {
    if (!uid || !email) {
      throw new Error("Cannot bootstrap user profile without valid UID and email.");
    }

    const docRef = doc(db, "users", uid);

    await runTransaction(db, async (transaction) => {
      const docSnap = await transaction.get(docRef);

      // If profile already exists, do not overwrite it (Idempotent check)
      if (docSnap.exists()) {
        return;
      }

      const initialProfile: UserProfile = {
        uid,
        displayName: displayName || "FairTab User",
        displayNameLower: (displayName || "FairTab User").toLowerCase(),
        email,
        photoURL: photoURL || "",
        defaultCurrency: "INR", // Default currency
        locale: typeof navigator !== "undefined" ? navigator.language || "en-IN" : "en-IN",
        timeZone: typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata" : "Asia/Kolkata",
        onboardingCompleted: false,
        accountStatus: "active",
        createdAt: serverTimestamp(),
        createdBy: uid,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
        version: 1,
        schemaVersion: 1,
      };

      transaction.set(docRef, initialProfile);
    });
  },

  /**
   * Updates only self-service fields on user profiles.
   * Increments version, validates immutable properties client-side.
   */
  async updateUserProfile(uid: string, updates: Partial<Pick<UserProfile, "displayName" | "photoURL" | "defaultCurrency" | "locale" | "timeZone" | "onboardingCompleted">>): Promise<void> {
    try {
      const { fairtabApi } = await import("../api/fairtabApi");
      await fairtabApi.accounts.updateProfile(updates);
      profileMemoryCache.delete(uid);
      return;
    } catch (apiErr: unknown) {
      console.warn("Backend updateUserProfile returned error, falling back to direct Firestore transaction:", apiErr);
    }

    // Direct Firestore transactional fallback conforming strictly to Firestore security rules:
    const docRef = doc(db, "users", uid);
    await runTransaction(db, async (transaction) => {
      const docSnap = await transaction.get(docRef);
      if (!docSnap.exists()) {
        throw new Error("User profile not found in Firestore.");
      }
      const existing = docSnap.data() as UserProfile;

      const newDisplayName = updates.displayName !== undefined ? updates.displayName.trim() : existing.displayName;
      const patch: Partial<UserProfile> = {
        updatedAt: serverTimestamp(),
        updatedBy: uid,
        version: (existing.version || 1) + 1,
      };

      if (updates.displayName !== undefined) {
        patch.displayName = newDisplayName;
        patch.displayNameLower = newDisplayName.toLowerCase();
      }
      if (updates.photoURL !== undefined) patch.photoURL = updates.photoURL;
      if (updates.defaultCurrency !== undefined) patch.defaultCurrency = updates.defaultCurrency;
      if (updates.locale !== undefined) patch.locale = updates.locale;
      if (updates.timeZone !== undefined) patch.timeZone = updates.timeZone;
      if (updates.onboardingCompleted !== undefined) patch.onboardingCompleted = updates.onboardingCompleted;

      transaction.update(docRef, patch);
    });
    profileMemoryCache.delete(uid);
  },

  async repairUserProfile(): Promise<{ success: boolean; repairedCount: number }> {
    try {
      const { fairtabApi } = await import("../api/fairtabApi");
      return (await fairtabApi.accounts.repairProfile()) as { success: boolean; repairedCount: number };
    } catch {
      return { success: false, repairedCount: 0 };
    }
  }
};
