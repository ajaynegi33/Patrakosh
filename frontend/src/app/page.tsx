import { CarFront, FileCheck2, ShieldCheck } from "lucide-react";
import { BackendStatusBadge } from "@/components/BackendStatusBadge";

const STAGE_ONE_MODULES = [
  {
    title: "Vehicle-First Policy Ledger",
    description: "Tracks 2W, Private Car, GCV, PCV & Misc-D with split OD/TP dates and IRDAI NCB slabs.",
    icon: CarFront,
  },
  {
    title: "UIDAI-Safe R2 Document Vault",
    description: "Stores compressed WebP RC, PAN, previous policy PDFs, and last-4-digit masked Aadhaar.",
    icon: FileCheck2,
  },
  {
    title: "Strong Argon2id & Bearer Auth",
    description: "RFC 9106 password hashing with revocable cross-origin sessions across free domains.",
    icon: ShieldCheck,
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-[100dvh] bg-[var(--surface-canvas)]">
      <header
        className="sticky top-0 z-10 border-b border-[var(--border-subtle)] bg-white/85 backdrop-blur-md"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="patrakosh-container flex h-14 items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand-primary)] text-white"
              aria-hidden="true"
            >
              <ShieldCheck className="h-4 w-4 text-amber-400" strokeWidth={1.75} />
            </span>
            <span className="heading-tight text-base font-semibold text-[var(--brand-primary)]">
              Patrakosh
            </span>
          </div>
          <BackendStatusBadge />
        </div>
      </header>

      <main
        className="patrakosh-container py-5 sm:py-8"
        style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom, 0px))" }}
      >
        <section className="rounded-xl border border-[var(--border-subtle)] bg-white p-4 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-accent)]">
            Stage 1 · Motor Insurance Foundation
          </p>
          <h1 className="heading-tight mt-1.5 text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
            Step 1 Workspace Ready
          </h1>
          <p className="prose-cap mt-2 text-sm text-[var(--text-secondary)]">
            Bounded mobile-native shell (320px–1400px) with tight mobile padding, React Compiler,
            and clean cross-origin Go API wiring. Live dashboard &amp; renewal queue variants arrive
            in Step 5.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {STAGE_ONE_MODULES.map((moduleItem) => {
              const IconComponent = moduleItem.icon;
              return (
                <article
                  key={moduleItem.title}
                  className="hover-card rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5 transition-colors duration-150"
                >
                  <div className="flex items-center gap-2 text-[var(--brand-primary)]">
                    <IconComponent className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {moduleItem.title}
                    </h2>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {moduleItem.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
