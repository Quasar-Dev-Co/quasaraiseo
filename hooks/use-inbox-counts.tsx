"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Socket } from "socket.io-client";

import { useAuth } from "@/hooks/use-auth";
import { authToken, clientMessagesApi, realtimeUrl } from "@/lib/client-messages-api";

// The numbers in the menu next to Client approvals, Enquiries and Client messages, on every page.
// Live: the backend says that something changed (Socket.IO /team), then they are counted again. One
// connection for the whole visit: this sits above the pages, so it stays open between them.

interface InboxCounts { messages: number; enquiries: number; approvals?: number }
const NONE: InboxCounts = { messages: 0, enquiries: 0 };
const InboxCountsContext = createContext<InboxCounts>(NONE);

export function InboxCountsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState<{ userId: string; counts: InboxCounts } | null>(null);

  useEffect(() => {
    const token = authToken();
    if (!userId || !token) return undefined;
    let closed = false;
    let asked = 0;
    let socket: Socket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const count = async () => {
      const turn = ++asked;
      // On a failure the last numbers stay; the next change or reconnect counts again.
      const counts = await clientMessagesApi.counts().catch(() => null);
      if (counts && !closed && turn === asked) setState({ userId, counts });
    };
    // Changes often come in pairs (a message, then "read"): count once for all of them.
    const soon = () => { clearTimeout(timer); timer = setTimeout(count, 150); };
    const onVisible = () => { if (!document.hidden) soon(); };
    document.addEventListener("visibilitychange", onVisible);
    count();
    // Loaded when needed, so pages without a login stay small.
    import("socket.io-client").then(({ io }) => {
      if (closed) return;
      socket = io(`${realtimeUrl()}/team`, { auth: { token }, transports: ["websocket", "polling"] });
      socket.on("connect", soon);
      socket.on("thread", soon);
      socket.on("enquiry", soon);
      socket.on("approval", soon);
    }).catch(() => undefined);
    return () => {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      socket?.close();
    };
  }, [userId]);

  // Never show one person's numbers to the next one who signs in.
  const counts = state && state.userId === userId ? state.counts : NONE;
  return <InboxCountsContext.Provider value={counts}>{children}</InboxCountsContext.Provider>;
}

export const useInboxCounts = () => useContext(InboxCountsContext);
