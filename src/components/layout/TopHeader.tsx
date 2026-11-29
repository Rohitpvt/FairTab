import React from "react";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { ThemeToggle } from "../feedback/FeedbackStates";
import { MemberAvatar } from "../ui/Avatar";
import { useAuth } from "../../features/auth/AuthProvider";

export interface TopHeaderProps {
  title: string;
  onSearchClick: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({ title, onSearchClick }) => {
  const { user, profile } = useAuth();
  const name = profile?.displayName || user?.displayName || user?.email || "User";
  const avatarUrl = profile?.photoURL || user?.photoURL || "";

  return (
    <header
      className="sticky top-0 right-0 left-0 border-b border-border-color liquid-glass-nav min-h-[56px] md:min-h-[64px] pt-[calc(env(safe-area-inset-top,0px)+12px)] pb-3 md:py-0 md:pt-0 flex items-center justify-between px-4 md:px-8 z-20"
    >
      {/* Page / Context title */}
      <div className="flex items-center gap-3">
        <h2 className="text-sm font-medium text-text-primary tracking-tight md:hidden">
          FairTab
        </h2>
        <span className="h-4 w-px bg-border-color md:hidden" />
        <h3 className="text-sm sm:text-base font-medium text-text-primary tracking-tight">
          {title}
        </h3>
      </div>

      {/* Utilities: Search, Theme, Profile */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Search launcher */}
        <button
          onClick={onSearchClick}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-secondary/70 hover:bg-surface-hover text-text-secondary hover:text-text-primary text-xs transition-colors duration-150 border border-border-color cursor-pointer h-9 min-w-[36px] md:min-w-[180px]"
          aria-label="Open command search"
        >
          <Search className="h-4 w-4 shrink-0 text-text-muted" strokeWidth={1.5} />
          <span className="hidden md:inline font-normal text-text-secondary">Search</span>
          <kbd className="hidden lg:inline-flex items-center justify-center h-5 px-1.5 rounded bg-surface-primary border border-border-color font-mono text-[10px] text-text-muted ml-auto">
            Ctrl K
          </kbd>
        </button>

        {/* Theme Toggle */}
        <ThemeToggle />

        {/* User Profile Avatar / Link to Settings */}
        <Link
          to="/settings"
          className="flex items-center gap-2 pl-1 rounded-lg hover:opacity-80 transition-opacity duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent-gold"
          aria-label="Go to Account Settings"
          title="Account Settings"
        >
          <MemberAvatar name={name} avatarUrl={avatarUrl} size="sm" />
          <span className="text-xs font-medium text-text-secondary hidden lg:inline max-w-[120px] truncate">
            {name}
          </span>
        </Link>
      </div>
    </header>
  );
};
export default TopHeader;
