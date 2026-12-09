"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { LoginFormSkeleton, PremiumSpinner } from "@/components/LoadingPrimitives";
import { PatrakoshLogo } from "@/components/PatrakoshLogo";
import { INDIAN_MOBILE_INPUT_PROPS } from "@/lib/indianFormat";
import { useAuth } from "@/lib/authSession";
import { getSetupStatus, loginWithPassword, setupInitialOwner } from "@/lib/patrakoshApi";
import { useFormAriaSync } from "@/lib/useFormAriaSync";

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading, setSession } = useAuth();
  const formRef = useRef<HTMLFormElement>(null);
  useFormAriaSync(formRef);

  const [checkingSetup, setCheckingSetup] = useState(true);
  const [ownerInitialized, setOwnerInitialized] = useState(true);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isAuthLoading) {
      return;
    }
    if (user) {
      router.replace("/renewals");
      return;
    }
    let active = true;
    setCheckingSetup(true);
    setSetupError(null);
    getSetupStatus()
      .then((res) => {
        if (active) setOwnerInitialized(res.ownerInitialized);
      })
      .catch((err) => {
        if (active) {
          setSetupError(
            err instanceof Error
              ? err.message
              : "Cannot reach Patrakosh API. Make sure the Go backend is running on port 8080 and ALLOWED_ORIGINS includes this URL.",
          );
        }
      })
      .finally(() => {
        if (active) setCheckingSetup(false);
      });
    return () => {
      active = false;
    };
  }, [isAuthLoading, retryTick, router, user]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");

    setIsSubmitting(true);
    try {
      if (!ownerInitialized) {
        const fullName = String(formData.get("fullName") ?? "").trim();
        const mobileNumber = String(formData.get("mobileNumber") ?? "").trim();
        const session = await setupInitialOwner({
          fullName,
          email,
          mobileNumber: mobileNumber || undefined,
          password,
        });
        setSession(session);
        toast.success("Agency Owner account created");
        router.replace("/renewals");
      } else {
        const session = await loginWithPassword({ email, password });
        setSession(session);
        toast.success(`Welcome back, ${session.user.fullName}`);
        router.replace("/renewals");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const apiTarget = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";
  const currentOrigin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--surface-canvas)] px-3 py-8">
      <div className="surface-card w-full max-w-md rounded-2xl p-5 sm:p-7">
        <PatrakoshLogo size="lg" showTagline />

        {checkingSetup ? (
          <LoginFormSkeleton />
        ) : setupError ? (
          <div className="mt-5 space-y-3 rounded-xl border border-amber-200 bg-[#fffbeb] p-4 text-xs text-amber-950">
            <p className="font-semibold">Cannot connect to Patrakosh API</p>
            <p className="leading-relaxed text-amber-900">
              {setupError} (target <span className="font-mono">{apiTarget}</span>
              {currentOrigin ? (
                <>
                  {" "}
                  from <span className="font-mono">{currentOrigin}</span>
                </>
              ) : null}
              ). Confirm the Go backend is running (<span className="font-mono">go run ./cmd/server</span>).
            </p>
            <button
              type="button"
              onClick={() => setRetryTick((n) => n + 1)}
              className="pressable inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <form ref={formRef} onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <h2 className="heading-tight text-base font-bold text-[var(--text-primary)]">
                {ownerInitialized ? "Sign in to your agency" : "First-Time Agency Owner Setup"}
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {ownerInitialized
                  ? "Use your agency email and password to access renewals and documents."
                  : "Create your primary Owner account. Once set up, only you can add staff members."}
              </p>
            </div>

            {!ownerInitialized ? (
              <>
                <div className="field-group">
                  <label
                    htmlFor="owner-full-name"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Full Name
                  </label>
                  <input
                    id="owner-full-name"
                    name="fullName"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    autoComplete="name"
                    enterKeyHint="next"
                    data-error="owner-full-name-error"
                    placeholder="e.g. Rajesh Sharma"
                    className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                  />
                  <p id="owner-full-name-error" className="field-error-msg">
                    Enter your full name (at least 2 characters).
                  </p>
                </div>

                <div className="field-group">
                  <label
                    htmlFor="owner-mobile"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Indian Mobile Number (optional)
                  </label>
                  <span id="owner-mobile-hint" className="block text-[11px] text-slate-500">
                    10-digit mobile number
                  </span>
                  <input
                    id="owner-mobile"
                    name="mobileNumber"
                    {...INDIAN_MOBILE_INPUT_PROPS}
                    enterKeyHint="next"
                    aria-describedby="owner-mobile-hint"
                    data-error="owner-mobile-error"
                    placeholder="9876543210"
                    className="tabular-figures mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
                  />
                  <p id="owner-mobile-error" className="field-error-msg">
                    Enter a valid 10-digit Indian mobile number.
                  </p>
                </div>
              </>
            ) : null}

            <div className="field-group">
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Email Address
              </label>
              <span id="auth-email-hint" className="block text-[11px] text-slate-500">
                Format: name@agency.in
              </span>
              <input
                id="auth-email"
                name="email"
                type="email"
                required
                spellCheck={false}
                autoCapitalize="none"
                autoComplete="username"
                enterKeyHint="next"
                aria-describedby="auth-email-hint"
                data-error="auth-email-error"
                placeholder="owner@agency.in"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[var(--text-primary)]"
              />
              <p id="auth-email-error" className="field-error-msg">
                Enter a valid email address.
              </p>
            </div>

            <div className="field-group">
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Password
              </label>
              {!ownerInitialized ? (
                <span id="auth-password-hint" className="block text-[11px] text-slate-500">
                  Minimum 10 characters (hashed with strong Argon2id)
                </span>
              ) : null}
              <div className="relative mt-1">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={ownerInitialized ? 1 : 10}
                  maxLength={128}
                  autoComplete={ownerInitialized ? "current-password" : "new-password"}
                  enterKeyHint="done"
                  aria-describedby={!ownerInitialized ? "auth-password-hint" : undefined}
                  data-error="auth-password-error"
                  placeholder={ownerInitialized ? "Enter password" : "At least 10 characters"}
                  className="min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-12 text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="pressable absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-slate-500"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p id="auth-password-error" className="field-error-msg">
                {ownerInitialized
                  ? "Password is required."
                  : "Password must be at least 10 characters long."}
              </p>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="pressable inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              {isSubmitting ? <PremiumSpinner className="h-4 w-4" /> : null}
              {ownerInitialized ? "Sign In to Patrakosh" : "Create Owner Account"}
            </button>
          </form>
        )}

        <div className="mt-5 border-t border-[var(--border-subtle)] pt-4 text-center">
          <Link
            href="/"
            className="link-hover inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Patrakosh home
          </Link>
        </div>
      </div>
    </div>
  );
}
