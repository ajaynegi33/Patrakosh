"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarClock,
  LogOut,
  PlusCircle,
  Search,
  ShieldCheck,
  Users,
  UserCog,
} from "lucide-react";
import { useAuth } from "@/lib/authSession";
import { OmniboxSearchDialog } from "./OmniboxSearchDialog";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading, signOut } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [isLoading, router, user]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--surface-canvas)] px-4">
        <div className="flex items-center gap-2.5 text-sm font-medium text-[var(--text-secondary)]">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand-primary)] text-white">
            <ShieldCheck className="h-4 w-4 text-amber-400" strokeWidth={1.75} />
          </span>
          Loading Patrakosh…
        </div>
      </div>
    );
  }

  const navItems = [
    { href: "/", label: "Renewals", icon: CalendarClock },
    { href: "/clients", label: "Clients", icon: Users },
    { href: "/policies/new", label: "New Policy", icon: PlusCircle },
    {
      href: "/staff",
      label: user.role === "OWNER" ? "Staff" : "Account",
      icon: UserCog,
    },
  ];

  const isNavActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--surface-canvas)]">
      {/* Sticky Apple-style translucent header */}
      <header
        className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-white/85 backdrop-blur-md"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="patrakosh-container flex h-14 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-4">
            <Link href="/" className="flex shrink-0 items-center gap-2">
              <span
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand-primary)] text-white"
                aria-hidden="true"
              >
                <ShieldCheck className="h-4 w-4 text-amber-400" strokeWidth={1.75} />
              </span>
              <span className="heading-tight text-sm font-bold text-[var(--brand-primary)] sm:text-base">
                Patrakosh
              </span>
            </Link>

            <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
              {navItems.map((item) => {
                const active = isNavActive(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`pressable inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                      active
                        ? "bg-[var(--brand-primary)] text-white"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search RC, client, mobile, or policy"
              className="pressable inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 text-xs font-medium text-[var(--text-secondary)] sm:px-3"
            >
              <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="hidden sm:inline">Search RC, phone…</span>
              <kbd className="hidden rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 lg:inline">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                void signOut().then(() => router.replace("/login"));
              }}
              aria-label="Sign out"
              title={`Sign out (${user.fullName})`}
              className="pressable inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 text-xs font-semibold text-slate-700"
            >
              <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="hidden lg:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main content container (tight 10px padding on 320px phones, capped at 1400px) */}
      <main
        className="patrakosh-container flex-1 pt-3 pb-24 sm:pt-5 md:pb-8"
      >
        {children}
      </main>

      {/* Mobile bottom tab navigation (<768px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border-subtle)] bg-white/95 backdrop-blur-md md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="grid grid-cols-4">
          {navItems.map((item) => {
            const active = isNavActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`pressable flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold ${
                  active ? "text-[var(--brand-primary)]" : "text-slate-500"
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${active ? "text-[var(--brand-interactive)]" : "text-slate-400"}`}
                  strokeWidth={active ? 2 : 1.75}
                  aria-hidden="true"
                />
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
