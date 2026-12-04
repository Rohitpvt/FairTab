/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation } from "react-router-dom";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "../../infrastructure/firebase/firebase";
import { useAuth } from "../../features/auth/AuthProvider";
import { parseTimestamp } from "../../utils/format";

export interface NotificationContextType {
  unseenCount: number;
  markAllAsSeen: () => void;
}

const DEFAULT_CONTEXT: NotificationContextType = {
  unseenCount: 0,
  markAllAsSeen: () => {},
};

export const NotificationContext = createContext<NotificationContextType>(DEFAULT_CONTEXT);

const getLastSeenStorageKey = (uid: string) =>
  `fairtab:${uid}:notifications:lastSeenAt`;

export const getStoredLastSeenAt = (uid: string): number => {
  try {
    const raw = localStorage.getItem(getLastSeenStorageKey(uid));
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
};

export const setStoredLastSeenAt = (uid: string, timestampMs: number): void => {
  try {
    localStorage.setItem(getLastSeenStorageKey(uid), String(timestampMs));
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions)
  }
};

export const countUnseenNotifications = (
  createdAtTimestamps: number[],
  lastSeenAt: number
): number => {
  let count = 0;
  for (const createdAtMs of createdAtTimestamps) {
    if (createdAtMs > lastSeenAt || (lastSeenAt === 0 && createdAtMs === 0)) {
      count += 1;
    }
  }
  return count;
};

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const location = useLocation();

  const [notifState, setNotifState] = useState<{
    uid: string;
    timestamps: number[];
  } | null>(null);
  const [seenState, setSeenState] = useState<{
    uid: string;
    lastSeenAt: number;
  } | null>(null);
  const maxCreatedAtRef = useRef<number>(0);

  const notifTimestamps = useMemo(
    () => (uid && notifState?.uid === uid ? notifState.timestamps : []),
    [uid, notifState]
  );

  const lastSeenAt = useMemo(
    () =>
      !uid
        ? 0
        : seenState?.uid === uid
          ? seenState.lastSeenAt
          : getStoredLastSeenAt(uid),
    [uid, seenState]
  );

  // Listen to user's notifications in real time
  useEffect(() => {
    if (!uid) {
      maxCreatedAtRef.current = 0;
      return;
    }

    const q = query(
      collection(db, `users/${uid}/notifications`),
      orderBy("createdAt", "desc")
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const timestamps: number[] = [];
        let maxTs = 0;
        snapshot.forEach((doc) => {
          const data = doc.data();
          const d = parseTimestamp(data.createdAt);
          const ts = d ? d.getTime() : 0;
          timestamps.push(ts);
          if (ts > maxTs) {
            maxTs = ts;
          }
        });
        maxCreatedAtRef.current = maxTs;
        setNotifState({ uid, timestamps });
      },
      (error) => {
        console.error("Error watching unseen notifications:", error);
      }
    );

    return () => unsubscribe();
  }, [uid]);

  const unseenCount = useMemo(
    () => (uid ? countUnseenNotifications(notifTimestamps, lastSeenAt) : 0),
    [uid, notifTimestamps, lastSeenAt]
  );

  const markAllAsSeen = useCallback(() => {
    if (!uid) return;
    const nextSeenAt = Math.max(Date.now(), maxCreatedAtRef.current);
    setStoredLastSeenAt(uid, nextSeenAt);
    setSeenState({ uid, lastSeenAt: nextSeenAt });
  }, [uid]);

  // Automatically mark notifications as seen while viewing /notifications
  useEffect(() => {
    if (!uid) return;
    if (location.pathname === "/notifications" && (unseenCount > 0 || lastSeenAt === 0)) {
      markAllAsSeen();
    }
  }, [uid, location.pathname, unseenCount, lastSeenAt, markAllAsSeen]);

  const value = useMemo(
    () => ({
      unseenCount,
      markAllAsSeen,
    }),
    [unseenCount, markAllAsSeen]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useUnseenNotifications = () => useContext(NotificationContext);
