import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  NotificationContext,
  countUnseenNotifications,
  getStoredLastSeenAt,
  setStoredLastSeenAt,
} from "../app/providers/NotificationProvider";
import { Sidebar } from "../components/layout/Sidebar";
import { MobileNavigation } from "../components/layout/MobileNavigation";

vi.mock("../features/auth/AuthProvider", () => ({
  useAuth: () => ({
    user: { uid: "user-1", email: "user@example.com" },
    profile: { displayName: "Test User" },
    signOut: vi.fn(),
  }),
}));

describe("Notification unseen count helpers", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test("countUnseenNotifications returns 0 when all notifications are older than or equal to lastSeenAt", () => {
    expect(countUnseenNotifications([1000, 2000, 3000], 3000)).toBe(0);
    expect(countUnseenNotifications([], 0)).toBe(0);
  });

  test("countUnseenNotifications counts only notifications newer than lastSeenAt", () => {
    expect(countUnseenNotifications([1000, 2500, 3000, 4500], 2500)).toBe(2);
  });

  test("countUnseenNotifications treats initial state (lastSeenAt=0) as all unseen", () => {
    expect(countUnseenNotifications([0, 1000, 2000], 0)).toBe(3);
  });

  test("persists and reads lastSeenAt per user in localStorage", () => {
    expect(getStoredLastSeenAt("user-1")).toBe(0);
    setStoredLastSeenAt("user-1", 1700000000000);
    expect(getStoredLastSeenAt("user-1")).toBe(1700000000000);
    expect(getStoredLastSeenAt("user-2")).toBe(0);
  });
});

describe("Notification icon badge rendering", () => {
  test("Sidebar renders no badge at all when unseenCount is 0", () => {
    render(
      <MemoryRouter>
        <NotificationContext.Provider value={{ unseenCount: 0, markAllAsSeen: vi.fn() }}>
          <Sidebar isCollapsed={false} onToggleCollapse={vi.fn()} />
        </NotificationContext.Provider>
      </MemoryRouter>
    );

    expect(screen.queryByTestId("sidebar-notification-badge")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sidebar-notification-badge-collapsed")).not.toBeInTheDocument();
  });

  test("Sidebar renders exact unseen count badge when expanded and on icon when collapsed", () => {
    const { rerender } = render(
      <MemoryRouter>
        <NotificationContext.Provider value={{ unseenCount: 4, markAllAsSeen: vi.fn() }}>
          <Sidebar isCollapsed={false} onToggleCollapse={vi.fn()} />
        </NotificationContext.Provider>
      </MemoryRouter>
    );

    const expandedBadge = screen.getByTestId("sidebar-notification-badge");
    expect(expandedBadge).toHaveTextContent("4");
    expect(screen.queryByTestId("sidebar-notification-badge-collapsed")).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <NotificationContext.Provider value={{ unseenCount: 4, markAllAsSeen: vi.fn() }}>
          <Sidebar isCollapsed={true} onToggleCollapse={vi.fn()} />
        </NotificationContext.Provider>
      </MemoryRouter>
    );

    const collapsedBadge = screen.getByTestId("sidebar-notification-badge-collapsed");
    expect(collapsedBadge).toHaveTextContent("4");
    expect(screen.queryByTestId("sidebar-notification-badge")).not.toBeInTheDocument();
  });

  test("MobileNavigation renders no badge when unseenCount is 0 and caps at 99+ above 99", () => {
    const { rerender } = render(
      <MemoryRouter>
        <NotificationContext.Provider value={{ unseenCount: 0, markAllAsSeen: vi.fn() }}>
          <MobileNavigation onAddClick={vi.fn()} onMoreClick={vi.fn()} />
        </NotificationContext.Provider>
      </MemoryRouter>
    );

    expect(screen.queryByTestId("mobile-notification-badge")).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <NotificationContext.Provider value={{ unseenCount: 3, markAllAsSeen: vi.fn() }}>
          <MobileNavigation onAddClick={vi.fn()} onMoreClick={vi.fn()} />
        </NotificationContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByTestId("mobile-notification-badge")).toHaveTextContent("3");

    rerender(
      <MemoryRouter>
        <NotificationContext.Provider value={{ unseenCount: 120, markAllAsSeen: vi.fn() }}>
          <MobileNavigation onAddClick={vi.fn()} onMoreClick={vi.fn()} />
        </NotificationContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByTestId("mobile-notification-badge")).toHaveTextContent("99+");
  });
});
