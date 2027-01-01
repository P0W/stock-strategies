import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import * as api from "./api";

const TRIAL = {
  username: "trialuser",
  hash: "1de04c49ce1b1bd6c8ce2af8f69213c3013cf2dbf4309cad043a4074c97a5156",
};
const IDLE_LIMIT = 60 * 60 * 1000;
const KEEP_ALIVE = 10 * 60 * 1000;

export const store = {
  get: (key: string) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage is blocked */ } },
  remove: (key: string) => { try { localStorage.removeItem(key); } catch { /* storage is blocked */ } },
};

interface SavedUser extends api.User { username?: string; trial?: boolean }

interface Session {
  user: SavedUser | null;
  message: string;
  signIn: (username: string, hash: string) => Promise<void>;
  signInTrial: () => Promise<void>;
  signOut: (message?: string) => void;
  update: (user: api.User) => void;
}

const SessionContext = createContext<Session>(null as unknown as Session);
export const useSession = () => useContext(SessionContext);

const savedUser = (): SavedUser | null => {
  try {
    const user = JSON.parse(store.get("user") || "null");
    const idleUntil = Number(store.get("logoutTimer"));
    // Visitors could once change the shared trial settings, so ignore any this browser kept.
    if (user?.trial) return { ...user, num_stocks: undefined, investment: undefined };
    return user && idleUntil && Date.now() > idleUntil ? null : user;
  } catch {
    return null;
  }
};

export const SessionProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<SavedUser | null>(savedUser);
  const [message, setMessage] = useState("");
  const current = useRef(user);
  current.current = user;

  const keep = (u: SavedUser) => {
    setUser(u);
    store.set("user", JSON.stringify(u));
  };

  const signOut = useCallback((why = "") => {
    setUser(null);
    setMessage(why);
    store.remove("user");
    store.remove("logoutTimer");
    api.forgetAll();
  }, []);

  const enter = async (username: string, hash: string, trial: boolean) => {
    const { fullName, email, phoneNumber, num_stocks, investment } = await api.login(username, hash);
    api.forgetAll();
    setMessage("");
    keep({ username, fullName, email, phoneNumber, num_stocks, investment, trial });
  };

  const isTrial = !!user?.trial;
  const signedIn = !!user;

  useEffect(() => {
    // Tabs share one login, so start afresh when another tab logs out or changes user.
    const changed = (e: StorageEvent) => {
      if (e.key !== "user" && e.key !== null) return;
      const other = savedUser();
      if (current.current && (!other || other.username !== current.current.username)) window.location.reload();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  useEffect(() => {
    // Trial access is open to everyone and does not expire, so a lapsed session is renewed quietly.
    api.setSessionRenewal(isTrial ? () => api.login(TRIAL.username, TRIAL.hash) : null);
    api.setOnExpired(() => signOut("Your session ended. Log in again to continue."));
  }, [isTrial, signOut]);

  useEffect(() => {
    if (!signedIn || isTrial) return;
    let last = 0;
    let pinged = Date.now();
    let deadline = Date.now() + IDLE_LIMIT;
    store.set("logoutTimer", String(deadline));
    const check = () => {
      // Another tab may have seen activity more recently than this one.
      const idle = Date.now() > Math.max(deadline, Number(store.get("logoutTimer")));
      if (idle) {
        api.logout().catch(() => {});
        signOut("You were logged out after an hour without activity.");
      }
      return idle;
    };
    const active = () => {
      if (Date.now() - last < 15000 || check()) return;
      last = Date.now();
      deadline = last + IDLE_LIMIT;
      store.set("logoutTimer", String(deadline));
      // The server drops a session after 75 minutes without a request.
      if (last - pinged > KEEP_ALIVE) {
        pinged = last;
        api.getProfile().catch(() => {});
      }
    };
    active();
    const events = ["mousemove", "keydown", "pointerdown", "scroll"];
    events.forEach((e) => window.addEventListener(e, active, { passive: true }));
    const timer = setInterval(check, 30000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, active));
      clearInterval(timer);
    };
  }, [signedIn, isTrial, signOut]);

  return (
    <SessionContext.Provider value={{
      user, message, signOut,
      signIn: (name, hash) => enter(name, hash, false),
      signInTrial: () => enter(TRIAL.username, TRIAL.hash, true),
      update: (u) => {
        // A slow save can finish after logging out, and must not bring that user back.
        if (current.current && current.current.username === user?.username) keep({ ...current.current, ...u });
      },
    }}>{children}</SessionContext.Provider>
  );
};
