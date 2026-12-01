"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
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
import { OmniboxSearchDialog } from "./OmniboxSearchDialog";
import { PatrakoshLogo } from "./PatrakoshLogo";

const SIDEBAR_STORAGE_KEY = "patrakosh_sidebar_collapsed_v1";

interface AppShellProps {
  children: ReactNode;
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PK";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading, signOut } = useAuth();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access failures.
    }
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
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--surface-canvas)] px-4">
        <div className="flex flex-col items-center gap-3 text-sm font-medium text-[var(--text-secondary)]">
          <PatrakoshLogo size="md" />
          <span className="text-xs text-stone-500">Opening workspace…</span>
        </div>
      </div>
    );
  }

  const isOwner = user.role === "OWNER";
  const sidebarNavItems = [
    { href: "/", label: "Renewals", icon: CalendarClock },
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
    { href: "/", label: "Renewals", icon: CalendarClock },
    { href: "/clients", label: "Clients", icon: Users },
    { href: "/policies/new", label: "Add Policy", icon: FilePlus2 },
    {
      href: "/staff",
      label: isOwner ? "Staff" : "Account",
      icon: UserCog,
    },
  ];

  const isNavActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const handleSignOut = () => {
    void signOut().then(() => router.replace("/login"));
  };

  const initials = getInitials(user.fullName);

  return (
    <div className="flex min-h-[100dvh] bg-[var(--surface-canvas)]">
      {/* Desktop Pure-White Collapsible Left Sidebar (>= 768px) */}
      <aside
        aria-label="Primary sidebar"
        className={`relative z-20 hidden shrink-0 flex-col border-r border-[var(--border-subtle)] bg-white transition-[width] duration-200 ease-[var(--ease-out)] md:sticky md:top-0 md:flex md:h-[100dvh] ${
          collapsed ? "w-[76px]" : "w-[248px]"
        }`}
      >
        {/* Floating circular collapse handle straddling the sidebar border */}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="pressable absolute -right-3.5 top-16 z-30 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-white text-zinc-500 shadow-[0_2px_8px_rgba(0,0,0,0.08)] hover:text-zinc-900"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" strokeWidth={2} />
          ) : (
            <ChevronLeft className="h-4 w-4" strokeWidth={2} />
          )}
        </button>

        {/* Sidebar Brand Header */}
        <div
          className={`flex items-center ${
            collapsed ? "justify-center px-2 pt-5 pb-4" : "px-4 pt-5 pb-4"
          }`}
        >
          <Link href="/" aria-label="Patrakosh Home" className="min-w-0">
            <PatrakoshLogo collapsed={collapsed} size="md" showTagline />
          </Link>
        </div>

        {/* Sidebar Quick Search Trigger */}
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search RC, client, mobile, or policy"
            title="Search RC, mobile, client (⌘K)"
            className={`pressable flex min-h-10 w-full items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] text-xs font-medium text-[var(--text-secondary)] ${
              collapsed ? "justify-center px-0" : "justify-between gap-2 px-3"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Search className="h-4 w-4 shrink-0 text-stone-400" strokeWidth={1.75} />
              {!collapsed ? <span className="truncate">Search RC, phone…</span> : null}
            </span>
            {!collapsed ? (
              <kbd className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-white px-1.5 py-0.5 font-mono text-[10px] text-stone-500">
                ⌘K
              </kbd>
            ) : null}
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-1">
          {sidebarNavItems.map((item) => {
            const active = isNavActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                className={`pressable flex min-h-11 items-center rounded-xl text-[13px] ${
                  collapsed ? "justify-center px-0" : "gap-3 px-3"
                } ${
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
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
              </Link>
            );
          })}
        </nav>

        {/* Bottom User Profile & Sign Out Footer */}
        <div className="border-t border-[var(--border-subtle)] px-3 py-3.5">
          <div
            className={`flex items-center ${
              collapsed ? "justify-center" : "gap-2.5 px-1"
            }`}
          >
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200/80"
              title={`${user.fullName} (${user.role})`}
            >
              {initials}
            </span>
            {!collapsed ? (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {user.fullName}
                </p>
                <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  {user.role}
                </p>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            title={collapsed ? "Sign Out" : undefined}
            className={`pressable sidebar-link mt-2.5 flex min-h-10 w-full items-center rounded-xl text-[13px] font-medium text-[#57534e] ${
              collapsed ? "justify-center px-0" : "gap-3 px-3"
            }`}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0 text-stone-400" strokeWidth={1.75} />
            {!collapsed ? <span>Sign Out</span> : null}
          </button>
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
              <Link href="/" className="min-w-0" aria-label="Patrakosh Home">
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

      {/* Mobile Slide-Over Sidebar Drawer (< 768px) */}
      <div
        aria-hidden={!mobileDrawerOpen}
        className={`fixed inset-0 z-40 md:hidden ${
          mobileDrawerOpen ? "pointer-events-auto" : "pointer-events-none"
        }`}
      >
        <div
          onClick={() => setMobileDrawerOpen(false)}
          className={`absolute inset-0 bg-black/35 backdrop-blur-[2px] transition-opacity duration-200 ${
            mobileDrawerOpen ? "opacity-100" : "opacity-0"
          }`}
        />
        <aside
          aria-label="Mobile navigation drawer"
          className={`relative flex h-full w-[276px] max-w-[82vw] flex-col bg-white shadow-[0_12px_36px_rgba(0,0,0,0.16)] transition-transform duration-200 ease-[var(--ease-drawer)] ${
            mobileDrawerOpen ? "translate-x-0" : "-translate-x-full"
          }`}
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
            {sidebarNavItems.map((item) => {
              const active = isNavActive(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileDrawerOpen(false)}
                  className={`pressable flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm ${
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

          <div className="border-t border-[var(--border-subtle)] px-4 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
                {initials}
              </span>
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
