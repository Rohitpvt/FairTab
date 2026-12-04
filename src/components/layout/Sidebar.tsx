import React from "react";
import { NavLink } from "react-router-dom";
import {
  Home,
  Compass,
  DollarSign,
  CheckSquare,
  BarChart2,
  Repeat,
  Bell,
  Settings,
  ChevronLeft,
  ChevronRight,
  Wallet,
  LogOut,
} from "lucide-react";
import { useAuth } from "../../features/auth/AuthProvider";
import { useUnseenNotifications } from "../../app/providers/NotificationProvider";
import { BrandLogo } from "../ui/BrandLogo";

export interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isCollapsed,
  onToggleCollapse,
}) => {
  const { signOut } = useAuth();
  const { unseenCount } = useUnseenNotifications();

  const menuItems = [
    { label: "Overview", path: "/overview", icon: Home },
    { label: "Groups", path: "/groups", icon: Compass },
    { label: "Expenses", path: "/expenses", icon: DollarSign },
    { label: "Settlements", path: "/settlements", icon: CheckSquare },
    { label: "Analytics & Insights", path: "/analytics", icon: BarChart2 },
    { label: "Budgets", path: "/budgets", icon: Wallet },
    { label: "Recurring", path: "/recurring", icon: Repeat },
    { label: "Notifications", path: "/notifications", icon: Bell },
    { label: "Settings", path: "/settings", icon: Settings },
  ];

  return (
    <aside
      className={`hidden md:flex flex-col h-screen sticky top-0 border-r border-border-color bg-bg-deep z-30 transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width] ${
        isCollapsed ? "w-[72px]" : "w-[256px]"
      }`}
    >
      {/* Brand logo header */}
      <div className="flex items-center px-4 py-4 border-b border-border-color min-h-[64px] overflow-hidden">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo size="md" className="shrink-0 rounded-lg" />
          <div
            className={`flex flex-col overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isCollapsed ? "max-w-0 opacity-0 pointer-events-none" : "max-w-[160px] opacity-100"
            }`}
          >
            <span className="font-semibold text-base text-text-primary tracking-tight leading-none">
              FairTab
            </span>
            <span className="text-[11px] font-normal text-text-muted mt-1">
              Split Fairly
            </span>
          </div>
        </div>
      </div>

      {/* Nav Link Listings */}
      <nav className="flex-1 px-3 py-4 flex flex-col gap-1 overflow-y-auto overflow-x-hidden">
        {menuItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              viewTransition
              className={({ isActive }) =>
                `flex items-center h-9 px-3 rounded-lg text-sm font-medium transition-[color,background-color] duration-150 group relative ${
                  isActive
                    ? "bg-surface-secondary text-text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] border border-border-color"
                    : "text-text-secondary hover:bg-surface-hover/60 hover:text-text-primary border border-transparent"
                } ${isCollapsed ? "justify-center" : "gap-2.5"}`
              }
              title={isCollapsed ? item.label : undefined}
            >
              {({ isActive }) => (
                <>
                  {isActive && !isCollapsed && (
                    <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-accent-gold" />
                  )}
                  <div className="relative shrink-0">
                    <Icon
                      className={`h-[18px] w-[18px] transition-colors duration-150 ${
                        isActive ? "text-accent-gold" : "text-text-muted group-hover:text-text-secondary"
                      }`}
                      strokeWidth={1.5}
                    />
                    {item.path === "/notifications" && unseenCount > 0 && isCollapsed && (
                      <span
                        data-testid="sidebar-notification-badge-collapsed"
                        aria-label={`${unseenCount} unseen notifications`}
                        className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-danger text-white text-[10px] font-bold leading-none flex items-center justify-center shadow-sm ring-2 ring-bg-deep financial-number"
                      >
                        {unseenCount > 99 ? "99+" : unseenCount}
                      </span>
                    )}
                  </div>
                  <span
                    className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isCollapsed ? "max-w-0 opacity-0" : "max-w-[180px] opacity-100"
                    }`}
                  >
                    {item.label}
                  </span>
                  {item.path === "/notifications" && unseenCount > 0 && !isCollapsed && (
                    <span
                      data-testid="sidebar-notification-badge"
                      aria-label={`${unseenCount} unseen notifications`}
                      className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-danger text-white text-[11px] font-bold leading-none flex items-center justify-center shadow-sm financial-number"
                    >
                      {unseenCount > 99 ? "99+" : unseenCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom Actions: Sign Out & Collapse Trigger */}
      <div className="p-3 border-t border-border-color flex flex-col gap-1">
        {/* Sign Out Button */}
        <button
          onClick={() => signOut()}
          className={`flex items-center h-9 px-3 rounded-lg text-sm font-medium text-text-secondary hover:text-danger hover:bg-danger/10 transition-colors duration-150 cursor-pointer group ${
            isCollapsed ? "justify-center" : "gap-2.5"
          }`}
          title={isCollapsed ? "Sign Out" : undefined}
          aria-label="Sign out"
        >
          <LogOut className="h-[18px] w-[18px] shrink-0 text-text-muted group-hover:text-danger" strokeWidth={1.5} />
          <span
            className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isCollapsed ? "max-w-0 opacity-0" : "max-w-[180px] opacity-100"
            }`}
          >
            Sign Out
          </span>
        </button>

        {/* Collapse button trigger */}
        <button
          onClick={onToggleCollapse}
          className={`flex items-center h-9 px-3 rounded-lg text-xs font-medium text-text-muted hover:text-text-primary hover:bg-surface-hover/60 transition-colors duration-150 cursor-pointer ${
            isCollapsed ? "justify-center" : "gap-2.5"
          }`}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCollapsed ? (
            <ChevronRight className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
          ) : (
            <ChevronLeft className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
          )}
          <span
            className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isCollapsed ? "max-w-0 opacity-0" : "max-w-[180px] opacity-100"
            }`}
          >
            Collapse
          </span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;

