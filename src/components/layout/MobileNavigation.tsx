import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Home, Compass, Plus, Bell, Menu } from "lucide-react";

import { triggerHaptic } from "../../utils/haptics";
import { useUnseenNotifications } from "../../app/providers/NotificationProvider";

export interface MobileNavigationProps {
  onAddClick: () => void;
  onMoreClick: () => void;
  isMoreOpen?: boolean;
}

const TABS = [
  { label: "Home", path: "/overview", icon: Home },
  { label: "Groups", path: "/groups", icon: Compass },
  { label: "Add", path: "#", icon: Plus, isAction: true },
  { label: "Activity", path: "/notifications", icon: Bell },
  { label: "More", path: "#more", icon: Menu, isMenuAction: true },
];

export const MobileNavigation: React.FC<MobileNavigationProps> = ({
  onAddClick,
  onMoreClick,
  isMoreOpen = false,
}) => {
  const location = useLocation();
  const { unseenCount } = useUnseenNotifications();

  const isDrawerRoute = [
    "/expenses",
    "/settlements",
    "/analytics",
    "/budgets",
    "/insights",
    "/recurring",
  ].some((p) => location.pathname.startsWith(p));

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 p-3 pb-safe z-30 pointer-events-none flex justify-center">
      <nav
        className="pointer-events-auto w-full max-w-[420px] rounded-xl liquid-glass-nav px-2 py-1.5 flex items-center justify-around relative overflow-hidden"
      >
        {TABS.map((tab, idx) => {
          const Icon = tab.icon;

          if (tab.isAction) {
            return (
              <div key={idx} className="flex items-center justify-center min-w-[52px] min-h-[44px]">
                <button
                  onClick={() => {
                    triggerHaptic("medium");
                    onAddClick();
                  }}
                  className="flex items-center justify-center cursor-pointer select-none z-20"
                  aria-label="Add new expense"
                >
                  <div className="h-10 w-10 rounded-lg bg-accent-gold hover:bg-accent-gold-hover flex items-center justify-center text-bg-base active:scale-[0.97] transition-[background-color,transform] duration-150">
                    <Plus className="h-5 w-5" strokeWidth={2} />
                  </div>
                </button>
              </div>
            );
          }

          if (tab.isMenuAction) {
            const isMenuHighlight = isMoreOpen || isDrawerRoute;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  onMoreClick();
                }}
                className={`relative flex flex-col items-center justify-center py-1 px-2 text-center select-none gap-0.5 min-w-[52px] min-h-[44px] rounded-lg transition-colors duration-150 cursor-pointer ${
                  isMenuHighlight
                    ? "text-text-primary font-medium"
                    : "text-text-muted hover:text-text-primary"
                }`}
                aria-label="Open more features menu"
              >
                {isMenuHighlight && (
                  <span className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-accent-gold" />
                )}
                <Icon
                  className={`h-[18px] w-[18px] ${
                    isMenuHighlight ? "text-accent-gold" : ""
                  }`}
                  strokeWidth={1.5}
                />
                <span className="text-[10px]">
                  {tab.label}
                </span>
              </button>
            );
          }

          return (
            <NavLink
              key={tab.path}
              to={tab.path}
              viewTransition
              onClick={() => triggerHaptic("selection")}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center py-1 px-2 text-center select-none gap-0.5 min-w-[52px] min-h-[44px] rounded-lg transition-colors duration-150 ${
                  isActive
                    ? "text-text-primary font-medium"
                    : "text-text-muted hover:text-text-primary"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-accent-gold" />
                  )}
                  <div className="relative">
                    <Icon
                      className={`h-[18px] w-[18px] ${
                        isActive ? "text-accent-gold" : ""
                      }`}
                      strokeWidth={1.5}
                    />
                    {tab.path === "/notifications" && unseenCount > 0 && (
                      <span
                        data-testid="mobile-notification-badge"
                        aria-label={`${unseenCount} unseen notifications`}
                        className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-danger text-white text-[10px] font-bold leading-none flex items-center justify-center shadow-sm ring-2 ring-bg-deep financial-number"
                      >
                        {unseenCount > 99 ? "99+" : unseenCount}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px]">
                    {tab.label}
                  </span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
export default MobileNavigation;
