"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getCurrentSession, logout } from "@/lib/api/services";
import type { Role, Session } from "@/lib/types";

export type GuardAction =
  | "approve"
  | "manageUsers"
  | "manageDevices"
  | "changeSettings"
  | "respond"
  | "viewAudit";

interface AuthContextValue {
  session: Session | null;
  ready: boolean;
  signIn: (session: Session) => void;
  signOut: () => Promise<void>;
  can: (action: GuardAction) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const ROLE_LABELS: Record<Role, string> = {
  ADMINISTRATOR: "Administrator",
  SECURITY_ANALYST: "Security Analyst",
  VIEWER: "Viewer",
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    getCurrentSession()
      .then((current) => {
        if (active) setSession(current);
      })
      .catch((error) => {
        console.error("[auth] Failed to restore session:", error);
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback((authenticatedSession: Session) => {
    setSession(authenticatedSession);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logout();
    } finally {
      setSession(null);
    }
  }, []);

  const can = useCallback(
    (action: GuardAction) => {
      const role = session?.user.role;
      if (!role) return false;

      switch (action) {
        case "approve":
        case "manageUsers":
        case "manageDevices":
        case "changeSettings":
        case "viewAudit":
          return role === "ADMINISTRATOR";

        case "respond":
          return role === "ADMINISTRATOR" || role === "SECURITY_ANALYST";

        default:
          return false;
      }
    },
    [session],
  );

  const value = useMemo(
    () => ({ session, ready, signIn, signOut, can }),
    [session, ready, signIn, signOut, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
