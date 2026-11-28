"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, WifiOff } from "lucide-react";
import { fetchBackendHealth } from "@/lib/apiClient";

type ConnectionState = "checking" | "connected" | "offline";

export function BackendStatusBadge() {
  const [connectionState, setConnectionState] = useState<ConnectionState>("checking");

  useEffect(() => {
    const controller = new AbortController();

    fetchBackendHealth(controller.signal)
      .then((health) => {
        setConnectionState(health.status === "ok" ? "connected" : "offline");
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setConnectionState("offline");
        }
      });

    return () => controller.abort();
  }, []);

  if (connectionState === "checking") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" aria-hidden="true" />
        Checking Go API…
      </span>
    );
  }

  if (connectionState === "connected") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ecfdf5] px-3 py-1 text-xs font-medium text-[#059669]">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Go API &amp; PostgreSQL Connected
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fef2f2] px-3 py-1 text-xs font-medium text-[#dc2626]">
      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      Go API Offline
    </span>
  );
}
