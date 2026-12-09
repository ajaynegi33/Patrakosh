"use client";

import Link from "next/link";
import { ArrowDown, ArrowRight, Check } from "lucide-react";
import { CrayonIllustration, type CrayonIllustrationName } from "@/components/CrayonIllustration";
import { IndianNumberPlate } from "@/components/IndianNumberPlate";
import { PatrakoshLogo } from "@/components/PatrakoshLogo";
import { VehicleIcon } from "@/components/VehicleIcon";
import { FLEET_SHOWCASE } from "@/components/home/demoData";
import { InteractiveDeskDemo } from "@/components/home/InteractiveDeskDemo";
import { useAuth } from "@/lib/authSession";

interface DailyMoment {
  id: string;
  sticker: CrayonIllustrationName;
  title: string;
  before: string;
  after: string;
  sampleQuote?: string;
}

const DAILY_MOMENTS: readonly DailyMoment[] = [
  {
    id: "morning-checkin",
    sticker: "home-renewal-calendar",
    title: "Morning check-in in 2 minutes, not 2 hours",
    before: "Flipping through diaries, Excel tabs, and sticky notes to see whose policy expires this week.",
    after:
      "Open Renewals Desk and your urgent 7-day expiries, 30-day upcoming renewals, and lapsed break-ins are already sorted at the top — with exact NCB progression ready before you call.",
  },
  {
    id: "whatsapp-zero",
    sticker: "home-whatsapp-zero",
    title: "Send reminders in your client’s language — at ₹0 cost",
    before: "Typing the same vehicle number, insurer name, and expiry date into WhatsApp 30 times every day.",
    after:
      "Pick Hinglish, Hindi, or English and tap once. Patrakosh fills in the client’s name, car model, plate number, and expiry date straight into your own WhatsApp — with zero SMS or API charges.",
    sampleQuote:
      "Namaste Rajesh Sharma ji, aapki Hyundai Creta SX (DL 8C AF 4921) ka HDFC ERGO motor insurance 05 Dec 2026 ko expire ho raha hai. Renewal quote ke liye yahan reply kijiye.",
  },
  {
    id: "rc-lookup",
    sticker: "home-rc-lookup",
    title: "Client calls for their RC or old policy? Find it in 3 seconds",
    before: "Digging through 6 months of WhatsApp chats and phone gallery screenshots while the client waits on the line.",
    after:
      "Search any plate number, client name, or mobile number and open their RC front/back, previous policy PDF, PAN, permit, or inspection photos right on that vehicle’s page.",
  },
];

interface TrustPillar {
  id: string;
  sticker: CrayonIllustrationName;
  title: string;
  description: string;
}

const TRUST_PILLARS: readonly TrustPillar[] = [
  {
    id: "masked-aadhaar",
    sticker: "home-masked-aadhaar",
    title: "Masked Aadhaar check built in",
    description:
      "Patrakosh never asks for full Aadhaar numbers. It records only the last 4 digits and confirms masked Aadhaar uploads so sensitive client KYC stays safe and compliant.",
  },
  {
    id: "owner-lock",
    sticker: "spot-owner-lock",
    title: "Staff help with renewals — without taking your client list",
    description:
      "Only the Agency Owner can bulk-export your Excel book. If a staff member leaves your office, deactivate their login in one tap — they are signed out from every phone and laptop immediately.",
  },
  {
    id: "private-vault",
    sticker: "home-private-vault",
    title: "Private folder per vehicle, never public links",
    description:
      "Every RC, PAN, permit, and policy PDF lives inside your private agency account, cleanly separated into Client KYC and Vehicle documents so nothing gets mixed up or leaked.",
  },
  {
    id: "excel-ownership",
    sticker: "home-excel-export",
    title: "Never locked in — download your Excel anytime",
    description:
      "It is your hard-earned book of business. Agency Owners can export their complete renewals sheet to Excel/CSV anytime, or sign out all devices in one click from Staff & Security.",
  },
];

const EXCEL_STEPS = [
  {
    step: "1",
    title: "Use your Excel sheet or sample file",
    detail: "Download our simple template or upload the renewals spreadsheet you already keep.",
  },
  {
    step: "2",
    title: "Preview every row before saving",
    detail: "Patrakosh checks vehicle plates and expiry dates first so you fix typos before anything saves.",
  },
  {
    step: "3",
    title: "Start sending reminders right away",
    detail: "Your urgent 7-day list, break-in queue, and monthly renewal value are ready immediately.",
  },
] as const;

export default function HomePage() {
  const { user } = useAuth();
  const isSignedIn = Boolean(user);
  const primaryHref = isSignedIn ? "/renewals" : "/login";

  return (
    <div className="min-h-[100dvh] bg-[var(--surface-canvas)] text-[var(--text-primary)]">
      {/* Section 0: Clean Sticky Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link
            href="/"
            aria-label="Patrakosh — Motor Agency Desk"
            className="min-w-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-primary)]"
          >
            <PatrakoshLogo size="sm" showTagline />
          </Link>

          <nav
            aria-label="Homepage sections"
            className="hidden items-center gap-7 text-sm font-medium text-[var(--text-secondary)] md:flex"
          >
            <a href="#demo" className="link-hover py-2">
              Live preview
            </a>
            <a href="#daily-work" className="link-hover py-2">
              Daily workflow
            </a>
            <a href="#document-safety" className="link-hover py-2">
              Document safety
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {isSignedIn ? (
              <Link
                href="/renewals"
                className="pressable btn-primary-hover inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white"
              >
                <span>Open Renewals Desk</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="link-hover inline-flex min-h-11 items-center px-3 text-sm font-semibold text-[var(--text-primary)]"
                >
                  Sign in
                </Link>
                <Link
                  href="/login"
                  className="pressable btn-primary-hover inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white"
                >
                  <span>Start your desk</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Section 1: Hero Banner (Focused so interactive demo peeks above the fold) */}
        <section className="mx-auto max-w-6xl px-4 pt-10 pb-8 sm:px-6 sm:pt-14 sm:pb-10">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-semibold tracking-wider text-[var(--brand-interactive)] uppercase">
              Built for Indian motor insurance agents &amp; agencies
            </p>

            <h1 className="heading-tight mt-3 text-balance text-3xl font-extrabold text-[var(--text-primary)] sm:text-5xl">
              <span className="relative inline-block">
                <span className="relative z-10">Never miss a motor renewal.</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/illustrations/scribble-hero-underline.svg"
                  alt=""
                  aria-hidden="true"
                  width={240}
                  height={56}
                  decoding="async"
                  draggable={false}
                  className="pointer-events-none absolute -bottom-2.5 left-1/2 h-auto w-[102%] max-w-[340px] -translate-x-1/2 select-none opacity-85 sm:-bottom-3.5 sm:max-w-[440px]"
                />
              </span>{" "}
              Never hunt through WhatsApp for an RC again.
            </h1>

            <p className="mx-auto mt-5 max-w-[62ch] text-pretty text-base leading-[1.6] text-[var(--text-secondary)] sm:text-lg">
              Keep every client’s vehicles, expiry dates, NCB, and documents in one simple desk — and
              send free WhatsApp renewal reminders in Hinglish, Hindi, or English with one tap.
            </p>

            {/* Primary & Secondary CTAs + Trazo demo pointer arrow */}
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href={primaryHref}
                className="pressable btn-primary-hover inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-6 text-base font-semibold text-white sm:w-auto"
              >
                <span>{isSignedIn ? "Open your Renewals Desk" : "Start your agency desk"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <div className="relative w-full sm:w-auto">
                <a
                  href="#demo"
                  className="pressable btn-secondary-hover inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white px-5 text-base font-semibold text-[var(--text-primary)] sm:w-auto"
                >
                  <span>Try the live desk below</span>
                  <ArrowDown className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                </a>

                {/* Subtle Trazo loopy arrow curving down into the interactive desk */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/illustrations/scribble-demo-arrow.svg"
                  alt=""
                  aria-hidden="true"
                  width={64}
                  height={64}
                  decoding="async"
                  draggable={false}
                  className="pointer-events-none absolute -right-18 top-3 hidden select-none object-contain md:block"
                />
              </div>
            </div>

            {/* Plain-language reassurance strip */}
            <ul
              role="list"
              className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-[var(--text-secondary)]"
            >
              <li className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                <span>₹0 WhatsApp reminders</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                <span>Works on phone &amp; laptop</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                <span>Upload your existing Excel sheet</span>
              </li>
            </ul>
          </div>
        </section>

        {/* Section 2: Interactive Product Demo */}
        <section id="demo" aria-label="Interactive Patrakosh Renewals Desk preview" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-24">
          <InteractiveDeskDemo />
        </section>

        {/* Section 3: How Your Daily Work Gets Easier */}
        <section
          id="daily-work"
          className="border-y border-[var(--border-subtle)] bg-white py-16 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wider text-[var(--brand-interactive)] uppercase">
                How your daily work gets easier
              </p>
              <h2 className="heading-tight mt-2 text-balance text-2xl font-extrabold text-[var(--text-primary)] sm:text-3xl">
                Built around the three calls every motor agent handles all day
              </h2>
              <p className="mt-3 max-w-[62ch] text-pretty text-base text-[var(--text-secondary)]">
                No complex software training. If you can use WhatsApp and read a vehicle plate, you
                already know how to use Patrakosh.
              </p>
            </div>

            <div className="mt-10 space-y-5">
              {DAILY_MOMENTS.map((moment) => (
                <article
                  key={moment.id}
                  className="grid grid-cols-1 items-start gap-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-5 sm:grid-cols-[96px_minmax(0,1fr)] sm:gap-7 sm:p-7"
                >
                  <div className="flex items-center justify-start sm:justify-center">
                    <CrayonIllustration name={moment.sticker} size={84} />
                  </div>

                  <div className="min-w-0 space-y-3">
                    <h3 className="heading-tight text-lg font-bold text-[var(--text-primary)] sm:text-xl">
                      {moment.title}
                    </h3>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-white p-4">
                        <p className="text-[11px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                          Before
                        </p>
                        <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                          {moment.before}
                        </p>
                      </div>

                      <div className="rounded-xl border border-[#a7f3d0] bg-[#ecfdf5]/75 p-4">
                        <p className="text-[11px] font-semibold tracking-wider text-[#047857] uppercase">
                          With Patrakosh
                        </p>
                        <p className="mt-1.5 text-sm leading-relaxed text-[#064e3b]">
                          {moment.after}
                        </p>
                      </div>
                    </div>

                    {moment.sampleQuote ? (
                      <div className="rounded-xl border border-[#bbf7d0] bg-white p-3.5 text-xs leading-relaxed text-[#064e3b]">
                        <span className="font-semibold text-[#047857]">Ready-to-send Hinglish example: </span>
                        &ldquo;{moment.sampleQuote}&rdquo;
                      </div>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>

            {/* Compact Break-in Inspection Callout */}
            <div className="mt-6 flex flex-col items-start gap-4 rounded-2xl border border-[#fed7aa] bg-[#fff7e6]/80 p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6">
              <CrayonIllustration name="home-breakin-camera" size={72} />
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#7c2d12]">
                  Spot break-in cases before NCB is lost
                </h3>
                <p className="mt-1 max-w-[65ch] text-pretty text-sm leading-relaxed text-[#9a3412]">
                  Lapsed policies automatically move into your Break-in tab so you can schedule vehicle
                  inspection quickly and store the inspection photos right beside the vehicle’s RC.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Built for Every Indian Motor Vehicle */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[var(--brand-interactive)] uppercase">
              Made for Indian motor insurance
            </p>
            <h2 className="heading-tight mt-2 text-balance text-2xl font-extrabold text-[var(--text-primary)] sm:text-3xl">
              Every plate, every vehicle class, every insurer
            </h2>
            <p className="mt-3 max-w-[62ch] text-pretty text-base text-[var(--text-secondary)]">
              Private white plates, green EVs, and yellow commercial trucks or autos — Patrakosh
              tracks Comprehensive, Own Damage (SAOD), and Third-Party policies along with commercial
              permits and fitness certificates.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {FLEET_SHOWCASE.map((vehicle) => (
              <div
                key={vehicle.id}
                className="surface-card flex flex-col items-center rounded-2xl p-4 text-center"
              >
                <VehicleIcon
                  category={vehicle.category}
                  makeAndModel={vehicle.makeAndModel}
                  fuelType={vehicle.fuelType}
                  subtype={vehicle.subtype}
                  size={60}
                  framed={false}
                />
                <div className="mt-3">
                  <IndianNumberPlate
                    registrationNumber={vehicle.registrationNumber}
                    category={vehicle.category}
                    fuelType={vehicle.fuelType}
                    size="sm"
                  />
                </div>
                <p className="mt-2.5 text-sm font-bold text-[var(--text-primary)]">
                  {vehicle.title}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{vehicle.subtitle}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 5: Why You Can Trust Patrakosh With Client Documents */}
        <section
          id="document-safety"
          className="border-y border-[var(--border-subtle)] bg-white py-16 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wider text-[var(--brand-interactive)] uppercase">
                Document safety &amp; ownership
              </p>
              <h2 className="heading-tight mt-2 text-balance text-2xl font-extrabold text-[var(--text-primary)] sm:text-3xl">
                Your client book stays yours. Your documents stay locked.
              </h2>
              <p className="mt-3 max-w-[62ch] text-pretty text-base text-[var(--text-secondary)]">
                Insurance agencies run on trust. Patrakosh is built with strict rules to keep your
                clients’ KYC safe and protect the book of business you spent years building.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2">
              {TRUST_PILLARS.map((pillar) => (
                <article
                  key={pillar.id}
                  className="flex flex-col items-start gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-6 sm:flex-row sm:gap-5"
                >
                  <CrayonIllustration name={pillar.sticker} size={72} />
                  <div className="min-w-0">
                    <h3 className="heading-tight text-lg font-bold text-[var(--text-primary)]">
                      {pillar.title}
                    </h3>
                    <p className="mt-2 text-pretty text-sm leading-relaxed text-[var(--text-secondary)]">
                      {pillar.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Section 6: Switch From Excel in 2 Minutes */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <div className="surface-card rounded-2xl p-6 sm:p-10">
            <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold tracking-wider text-[var(--brand-interactive)] uppercase">
                  Already tracking policies in Excel?
                </p>
                <h2 className="heading-tight mt-2 text-balance text-2xl font-extrabold text-[var(--text-primary)] sm:text-3xl">
                  Move from Excel or diary to Patrakosh in 2 minutes
                </h2>
                <p className="mt-2 max-w-[60ch] text-pretty text-base text-[var(--text-secondary)]">
                  No need to re-type hundreds of policies by hand. Upload your sheet, review every row
                  before saving, and your desk is live.
                </p>
              </div>
              <CrayonIllustration name="spot-csv-import" size={88} />
            </div>

            <ol className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
              {EXCEL_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4"
                >
                  <span className="tabular-figures inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#ecfdf5] text-xs font-bold text-[#047857] ring-1 ring-inset ring-[#a7f3d0]">
                    {item.step}
                  </span>
                  <h3 className="mt-3 text-base font-bold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {item.detail}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Section 7: Calm Final CTA */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-20">
          <div className="rounded-2xl border border-[#a7f3d0] bg-[#ecfdf5] px-6 py-10 text-center sm:px-10 sm:py-14">
            <div className="mx-auto max-w-2xl">
              <div className="relative inline-flex items-start justify-center">
                <h2 className="heading-tight text-balance text-2xl font-extrabold text-[#064e3b] sm:text-3xl">
                  Ready to stop chasing expiry dates by hand?
                </h2>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/illustrations/scribble-cta-spark.svg"
                  alt=""
                  aria-hidden="true"
                  width={36}
                  height={36}
                  decoding="async"
                  draggable={false}
                  className="pointer-events-none -mt-3 ml-1 hidden h-9 w-9 shrink-0 select-none object-contain sm:block"
                />
              </div>

              <p className="mx-auto mt-3 max-w-[54ch] text-pretty text-base text-[#065f46]">
                Set up your Agency Owner account in under a minute and add your first policy or Excel
                sheet.
              </p>

              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  href={primaryHref}
                  className="pressable btn-primary-hover inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-6 text-base font-semibold text-white sm:w-auto"
                >
                  <span>{isSignedIn ? "Open your Renewals Desk" : "Open your Agency Desk"}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                {!isSignedIn ? (
                  <Link
                    href="/login"
                    className="link-hover inline-flex min-h-12 items-center px-4 text-sm font-semibold text-[#065f46]"
                  >
                    Sign in to existing agency
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-center sm:flex-row sm:px-6 sm:text-left">
          <div className="flex items-center gap-3">
            <PatrakoshLogo size="sm" />
            <span className="text-xs text-[var(--text-secondary)]">
              Motor Agency Desk · Built for Indian insurance agents
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 text-xs font-medium text-[var(--text-secondary)]">
            <a href="#demo" className="link-hover">
              Live preview
            </a>
            <a href="#daily-work" className="link-hover">
              Daily workflow
            </a>
            <a href="#document-safety" className="link-hover">
              Document safety
            </a>
            <Link href={primaryHref} className="link-hover font-semibold text-[var(--brand-interactive)]">
              {isSignedIn ? "Renewals Desk" : "Sign in"}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
