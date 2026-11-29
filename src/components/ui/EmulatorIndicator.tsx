import React from "react";

/**
 * Development-only floating status badge displaying emulator suite connectivity.
 */
export const EmulatorIndicator: React.FC = () => {
  const isDev = import.meta.env.DEV || import.meta.env.MODE === "development";
  const useEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === "true";

  if (!isDev || !useEmulators) return null;

  return (
    <div
      className="fixed bottom-20 md:bottom-6 right-6 z-50 px-3 py-1 bg-surface-elevated text-text-secondary text-xs font-mono rounded-md border border-border-color select-none pointer-events-none flex items-center gap-2"
      role="status"
    >
      <span className="w-1.5 h-1.5 bg-success rounded-full" />
      <span>Emulators</span>
    </div>
  );
};

export default EmulatorIndicator;
