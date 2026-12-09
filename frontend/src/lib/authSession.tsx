"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { SESSION_STORAGE_KEY, UNAUTHORIZED_EVENT } from "./apiClient";
import {
  fetchCurrentUser,
  logoutCurrentSession,
  type AgencyUser,
  type AuthSessionPayload,
} from "./patrakoshApi";

interface AuthContextValue {
  user: AgencyUser | null;
  accessToken: string | null;
  isLoading: boolean;
  setSession: (session: AuthSessionPayload) => void;
  clearSession: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AgencyUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const clearSession = useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
    setUser(null);
    setAccessToken(null);
  }, []);

  const setSession = useCallback((session: AuthSessionPayload) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
    setUser(session.user);
    setAccessToken(session.accessToken);
    setIsLoading(false);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logoutCurrentSession();
    } catch {
      // Clear local session regardless of network failure.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    const raw =
      typeof window !== "undefined" ? window.localStorage.getItem(SESSION_STORAGE_KEY) : null;
    if (!raw) {
      setIsLoading(false);
      return;
    }

    let parsed: AuthSessionPayload | null = null;
    try {
      parsed = JSON.parse(raw) as AuthSessionPayload;
    } catch {
      clearSession();
      setIsLoading(false);
      return;
    }

    if (
      !parsed?.accessToken ||
      (parsed.expiresAt && new Date(parsed.expiresAt).getTime() <= Date.now())
    ) {
      clearSession();
      setIsLoading(false);
      return;
    }

    // Verify stored token live against Go /api/v1/auth/me before marking the session active.
    fetchCurrentUser(parsed.accessToken)
      .then((res) => {
        if (!active) return;
        const refreshed: AuthSessionPayload = {
          accessToken: parsed!.accessToken,
          expiresAt: res.expiresAt,
          user: res.user,
        };
        window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(refreshed));
        setAccessToken(parsed!.accessToken);
        setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        clearSession();
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [clearSession]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleUnauthorized = () => {
      clearSession();
      toast.error("Session expired — please sign in again", { id: "session-expired" });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{ user, accessToken, isLoading, setSession, clearSession, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
