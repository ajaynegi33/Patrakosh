"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarClock,
  ChevronLeft,
  FilePlus2,
  FileSpreadsheet,
  LogOut,
  Menu,
  Search,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/authSession";
import { HumanAvatar } from "./HumanAvatar";
import { WorkspaceBootScreen } from "./LoadingPrimitives";
import { OmniboxSearchDialog } from "./OmniboxSearchDialog";
import { PatrakoshLogo } from "./PatrakoshLogo";

const SIDEBAR_STORAGE_KEY = "patrakosh_sidebar_collapsed_v1";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading, signOut } = useAuth();

  const [collapsed, setCollapsed] = useState(false);
  const [sidebarReady, setSidebarReady] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const drawerPanelRef = useRef<HTMLElement | null>(null);
  const drawerBackdropRef = useRef<HTMLDivElement | null>(null);
  const drawerDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    lastDx: number;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access failures.
    }
    let frame2 = 0;
    const frame1 = window.requestAnimationFrame(() => {
      frame2 = window.requestAnimationFrame(() => {
        setSidebarReady(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(frame1);
      if (frame2) window.cancelAnimationFrame(frame2);
    };
  }, []);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [isLoading, router, user]);

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      } else if (event.key === "Escape" && mobileDrawerOpen) {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [mobileDrawerOpen]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage write errors.
      }
      return next;
    });
  };

  if (isLoading || !user) {
    return <WorkspaceBootScreen />;
  }

  const isOwner = user.role === "OWNER";
  const sidebarNavItems = [
    { href: "/renewals", label: "Renewals", icon: CalendarClock },
    { href: "/clients", label: "Clients", icon: Users },
    { href: "/policies/new", label: "New Policy", icon: FilePlus2 },
    ...(isOwner ? [{ href: "/import", label: "Import / Export", icon: FileSpreadsheet }] : []),
    {
      href: "/staff",
      label: isOwner ? "Staff & Security" : "Account",
      icon: UserCog,
    },
  ];

  const mobileTabItems = [
    { href: "/renewals", label: "Renewals", icon: CalendarClock },
    { href: "/clients", label: "Clients", icon: Users },
    { href: "/policies/new", label: "Add Policy", icon: FilePlus2 },
    {
      href: "/staff",
      label: isOwner ? "Staff" : "Account",
      icon: UserCog,
    },
  ];

  const isNavActive = (href: string) => {
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const handleSignOut = () => {
    void signOut().then(() => router.replace("/login"));
  };

  // GPU-only swipe-to-dismiss on mobile drawer (writes directly to DOM refs: 0 React re-renders/frame)
  const handleDrawerPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (!mobileDrawerOpen || event.button !== 0 || drawerDragRef.current) return;
    drawerDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: Date.now(),
      lastDx: 0,
      active: false,
    };
  };

  const handleDrawerPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = drawerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;

    if (!drag.active) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        // User is scrolling vertically inside drawer nav; abort horizontal swipe.
        drawerDragRef.current = null;
        return;
      }
      if (Math.abs(dx) < 10) return;
      drag.active = true;
      drag.startTime = Date.now();
      event.currentTarget.setPointerCapture(event.pointerId);
      if (drawerPanelRef.current) {
        drawerPanelRef.current.dataset.dragging = "true";
      }
      if (drawerBackdropRef.current) {
        drawerBackdropRef.current.style.transition = "none";
      }
    }

    drag.lastDx = dx;
    const panel = drawerPanelRef.current;
    const backdrop = drawerBackdropRef.current;
    if (!panel) return;

    if (dx < 0) {
      panel.style.transform = `translate3d(${dx}px, 0, 0)`;
      if (backdrop) {
        const width = panel.offsetWidth || 276;
        backdrop.style.opacity = String(Math.max(0, 1 + dx / width));
      }
    } else {
      // Gentle rubber-banding resistance past left-docked resting edge
      const damped = Math.min(22, dx * 0.16);
      panel.style.transform = `translate3d(${damped}px, 0, 0)`;
    }
  };

  const finishDrawerDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = drawerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drawerDragRef.current = null;

    if (!drag.active) return;

    const panel = drawerPanelRef.current;
    const backdrop = drawerBackdropRef.current;
    if (panel) {
      delete panel.dataset.dragging;
      panel.style.transform = "";
    }
    if (backdrop) {
      backdrop.style.transition = "";
      backdrop.style.opacity = "";
    }

    const elapsedMs = Math.max(1, Date.now() - drag.startTime);
    const velocity = Math.abs(drag.lastDx) / elapsedMs;
    if (drag.lastDx < 0 && (Math.abs(drag.lastDx) >= 92 || velocity > 0.11)) {
      setMobileDrawerOpen(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] bg-[var(--surface-canvas)]">
      {/* Desktop Pure-White Collapsible Left Sidebar (>= 768px) */}
      <aside
        aria-label="Primary sidebar"
        data-collapsed={collapsed ? "true" : "false"}
        data-animated={sidebarReady ? "true" : "false"}
        className="pk-sidebar relative z-20 hidden shrink-0 flex-col border-r border-[var(--border-subtle)] bg-white md:sticky md:top-0 md:flex md:h-[100dvh]"
      >
        {/* Floating circular collapse handle straddling the sidebar border */}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="pk-sidebar-handle absolute -right-3.5 top-16 z-30 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-white text-zinc-500 shadow-[0_2px_8px_rgba(0,0,0,0.08)]"
        >
          <ChevronLeft className="pk-sidebar-chevron h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </button>

        {/* Inner clipping rail keeps icons pinned on a fixed left axis while labels cross-fade */}
        <div className="pk-sidebar-inner flex h-full min-w-0 flex-col overflow-hidden">
          {/* Sidebar Brand Header (40px mark anchored at x = 17px in both 248px & 76px states) */}
          <div className="flex items-center px-[17px] pt-5 pb-4">
            <Link href="/renewals" aria-label="Patrakosh Renewals Desk" className="min-w-0">
              <PatrakoshLogo collapsed={collapsed} size="md" showTagline />
            </Link>
          </div>

          {/* Sidebar Quick Search Trigger (16px icon anchored at x = 29px) */}
          <div className="px-3 pb-3">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search RC, client, mobile, or policy"
              title="Search RC, mobile, client (⌘K)"
              className="pressable flex min-h-10 w-full items-center gap-2.5 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] pl-[17px] pr-2.5 text-xs font-medium text-[var(--text-secondary)]"
            >
              <Search className="h-4 w-4 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
              <span
                aria-hidden={collapsed || undefined}
                data-stagger="1"
                className="pk-sidebar-label flex min-w-0 flex-1 items-center justify-between gap-2"
              >
                <span className="truncate">Search RC, phone…</span>
                <kbd className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-white px-1.5 py-0.5 font-mono text-[10px] text-stone-500">
                  ⌘K
                </kbd>
              </span>
            </button>
          </div>

          {/* Navigation Links (18px icons anchored at x = 28px) */}
          <nav
            aria-label="Primary navigation"
            className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-3 py-1"
          >
            {sidebarNavItems.map((item, idx) => {
              const active = isNavActive(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  title={collapsed ? item.label : undefined}
                  className={`pressable flex min-h-11 items-center gap-3 overflow-hidden rounded-xl pl-[16px] pr-3 text-[13px] ${
                    active
                      ? "bg-[#ecfdf5] font-semibold text-[#047857]"
                      : "sidebar-link font-medium text-[#57534e]"
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      active ? "text-[#059669]" : "text-stone-400"
                    }`}
                    strokeWidth={active ? 2 : 1.75}
                    aria-hidden="true"
                  />
                  <span
                    aria-hidden={collapsed || undefined}
                    data-stagger={String(Math.min(6, idx + 2))}
                    className="pk-sidebar-label truncate"
                  >
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>

          {/* Bottom User Profile & Sign Out Footer (36px avatar at x = 19px, 18px icon at x = 28px) */}
          <div className="border-t border-[var(--border-subtle)] px-3 py-3.5">
            <div className="flex items-center gap-2.5 overflow-hidden pl-[7px]">
              <HumanAvatar
                seed={user.id}
                name={user.fullName}
                size="md"
                title={`${user.fullName} (${user.role})`}
              />
              <div
                aria-hidden={collapsed || undefined}
                data-stagger="7"
                className="pk-sidebar-label min-w-0 flex-1"
              >
                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {user.fullName}
                </p>
                <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  {user.role}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title={collapsed ? "Sign Out" : undefined}
              className="pressable sidebar-link mt-2.5 flex min-h-10 w-full items-center gap-3 overflow-hidden rounded-xl pl-[16px] pr-3 text-[13px] font-medium text-[#57534e]"
            >
              <LogOut
                className="h-[18px] w-[18px] shrink-0 text-stone-400"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span
                aria-hidden={collapsed || undefined}
                data-stagger="8"
                className="pk-sidebar-label"
              >
                Sign Out
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Right Column: Mobile Header + Main Workspace + Mobile Bottom Tabs */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Header (< 768px) */}
        <header
          className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-white/90 backdrop-blur-md md:hidden"
          style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
        >
          <div className="flex h-14 items-center justify-between gap-2 px-2.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-stone-700"
              >
                <Menu className="h-5 w-5" strokeWidth={1.85} />
              </button>
              <Link href="/renewals" className="min-w-0" aria-label="Patrakosh Renewals Desk">
                <PatrakoshLogo size="sm" />
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search RC, client, mobile, or policy"
              className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-stone-700"
            >
              <Search className="h-4 w-4" strokeWidth={1.85} />
            </button>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="patrakosh-container flex-1 pt-3.5 pb-24 sm:pt-5 md:py-7">
          {children}
        </main>
      </div>

      {/* Mobile Slide-Over Sidebar Drawer (< 768px) — GPU transform + swipe-to-dismiss */}
      <div
        aria-hidden={!mobileDrawerOpen}
        data-open={mobileDrawerOpen ? "true" : "false"}
        className={`pk-drawer-root fixed inset-0 z-40 md:hidden ${
          mobileDrawerOpen ? "pointer-events-auto" : "pointer-events-none"
        }`}
      >
        <div
          ref={drawerBackdropRef}
          onClick={() => setMobileDrawerOpen(false)}
          className="pk-drawer-backdrop absolute inset-0 cursor-pointer bg-black/35 backdrop-blur-[2px]"
        />
        <aside
          ref={drawerPanelRef}
          aria-label="Mobile navigation drawer"
          onPointerDown={handleDrawerPointerDown}
          onPointerMove={handleDrawerPointerMove}
          onPointerUp={finishDrawerDrag}
          onPointerCancel={finishDrawerDrag}
          className="pk-drawer-panel relative flex h-full w-[276px] max-w-[82vw] flex-col bg-white shadow-[0_12px_36px_rgba(0,0,0,0.16)]"
          style={{
            paddingTop: "env(safe-area-inset-top, 0px)",
            paddingBottom: "env(safe-area-inset-bottom, 0px)",
          }}
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
            <PatrakoshLogo size="sm" showTagline />
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="pressable flex h-11 w-11 items-center justify-center rounded-xl text-stone-500"
            >
              <X className="h-5 w-5" strokeWidth={1.75} />
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
            {sidebarNavItems.map((item, idx) => {
              const active = isNavActive(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileDrawerOpen(false)}
                  data-stagger={String(Math.min(5, idx + 1))}
                  className={`pk-drawer-item pressable flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm ${
                    active
                      ? "bg-[#ecfdf5] font-semibold text-[#047857]"
                      : "font-medium text-[#57534e]"
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      active ? "text-[#059669]" : "text-stone-400"
                    }`}
                    strokeWidth={active ? 2 : 1.75}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="pk-drawer-item border-t border-[var(--border-subtle)] px-4 py-4" data-stagger="5">
            <div className="flex items-center gap-2.5">
              <HumanAvatar seed={user.id} name={user.fullName} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {user.fullName}
                </p>
                <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  {user.role}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="pressable mt-3 flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 text-sm font-semibold text-stone-700"
            >
              <LogOut className="h-4 w-4 text-stone-500" strokeWidth={1.75} />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Native Mobile Bottom Tab Navigation (< 768px) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border-subtle)] bg-white/95 backdrop-blur-md md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="grid grid-cols-4 px-1">
          {mobileTabItems.map((item) => {
            const active = isNavActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`pressable flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold ${
                  active ? "text-[#047857]" : "text-stone-500"
                }`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full ${
                    active ? "bg-[#ecfdf5]" : "bg-transparent"
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] ${
                      active ? "text-[#059669]" : "text-stone-400"
                    }`}
                    strokeWidth={active ? 2.1 : 1.75}
                    aria-hidden="true"
                  />
                </span>
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <OmniboxSearchDialog isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
