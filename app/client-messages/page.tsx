"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { io, type Socket } from "socket.io-client";
import {
  AlertCircle, ArrowLeft, Bell, Check, CheckCheck, Globe, Loader2, MessagesSquare, Plus, RotateCcw, Search, Send, Smartphone, Trash2, X,
} from "lucide-react";

import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { PageHeader } from "@/components/dashboard/page-header";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle,
} from "@/components/ui/shadcn-alert-dialog";
import {
  authToken, clientMessagesApi, realtimeUrl,
  type ClientThread, type PortalSiteOption, type ThreadDetail, type ThreadStatus,
} from "@/lib/client-messages-api";

// Questions customers ask in the client portal, answered here live (Socket.IO). Customers get a
// push notification on their phone when we answer; when a message waits 5 hours, the backend
// emails whoever has to answer.

const card = "rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/50";
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
const field = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20 dark:border-white/10 dark:bg-slate-950 dark:text-white";

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const host = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

const STATUS: Record<ThreadStatus, { label: string; tone: string }> = {
  new: { label: "New", tone: "bg-brand-50 text-brand-800 dark:bg-brand-400/10 dark:text-brand-200" },
  progress: { label: "In progress", tone: "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200" },
  done: { label: "Done", tone: "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300" },
};
const TYPE: Record<ClientThread["type"], string> = { update: "Change", question: "Question", comment: "Comment" };

const TABS = [
  { id: "waiting", label: "Waiting for us", match: (t: ClientThread) => t.status !== "done" && !t.lastFromTeam },
  { id: "open", label: "Open", match: (t: ClientThread) => t.status !== "done" },
  { id: "done", label: "Done", match: (t: ClientThread) => t.status === "done" },
  { id: "all", label: "All", match: () => true },
] as const;
type Tab = (typeof TABS)[number]["id"];

type Typing = { threadId: string; from: "client" | "team"; name: string } | null;

function StatusBadge({ status }: { status: ThreadStatus }) {
  return <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${STATUS[status].tone}`}>{STATUS[status].label}</span>;
}

function TypingDots({ text }: { text: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
      <span className="inline-flex gap-0.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 dark:border-white/10 dark:bg-slate-900">
        {[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-pulse rounded-full bg-slate-400 motion-reduce:animate-none" style={{ animationDelay: `${i * 150}ms` }} />)}
      </span>
      {text}
    </p>
  );
}

// ─── One conversation ───

function Conversation({ id, typing, onTyping, onChanged, onDeleted, onBack }: {
  id: string; typing: Typing; onTyping: (threadId: string) => void; onChanged: () => void; onDeleted: () => void; onBack: () => void;
}) {
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const next = await clientMessagesApi.get(id);
      setDetail(next);
      setError(null);
      const last = next.messages.at(-1);
      // Opened and on screen: the customer sees "Seen".
      if (last && !last.fromTeam && !document.hidden && (!next.thread.teamReadAt || next.thread.teamReadAt < last.createdAt)) {
        await clientMessagesApi.read(id).catch(() => undefined);
        onChanged();
      }
    } catch (e) {
      setError(messageOf(e));
    }
  }, [id, onChanged]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
  }, [load]);
  // Live: the page reloads this conversation when it changes (see ClientMessages).
  useEffect(() => {
    const onReload = (e: Event) => { if ((e as CustomEvent<string>).detail === id) load(); };
    window.addEventListener("client-thread-changed", onReload);
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.removeEventListener("client-thread-changed", onReload); document.removeEventListener("visibilitychange", onVisible); };
  }, [id, load]);
  // Keep the newest message in view (scrolls only the chat, not the page).
  const lastSeen = detail?.thread.clientReadAt;
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [detail?.messages.length, typing, lastSeen]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      await clientMessagesApi.send(id, text);
      setDraft("");
      await load();
      onChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  };
  const setStatus = async (status: ThreadStatus) => {
    setBusy(true);
    try {
      await clientMessagesApi.setStatus(id, status);
      await load();
      onChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setAsking(false);
    setBusy(true);
    try {
      await clientMessagesApi.remove(id);
      onDeleted();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  if (!detail) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-slate-600 dark:text-slate-400">
        {error ? <span className="flex items-center gap-2 text-red-700 dark:text-red-300"><AlertCircle className="size-4" /> {error}</span> : <><Loader2 className="mr-2 size-4 animate-spin" /> Loading…</>}
      </div>
    );
  }
  const { thread, messages, clients, pushDevices } = detail;
  const last = messages.at(-1);
  const seen = last?.fromTeam && thread.clientReadAt && thread.clientReadAt >= last.createdAt;
  const clientTyping = typing?.threadId === id && typing.from === "client";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/5">
        <div className="flex min-w-0 items-start gap-2">
          <button type="button" onClick={onBack} className="mt-0.5 rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-white/10" aria-label="Back to the list">
            <ArrowLeft className="size-4" />
          </button>
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-950 dark:text-white">
              <span className="break-words">{thread.title}</span>
              <StatusBadge status={thread.status} />
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-slate-600 dark:text-slate-400">
              <a href={thread.siteUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 hover:underline"><Globe className="size-3.5" /> {thread.siteName}</a>
              <span>{TYPE[thread.type]}</span>
              {clients.length > 0 && <span className="break-all">{clients.map((c) => `${c.name} (${c.email})`).join(", ")}</span>}
              <span className="inline-flex items-center gap-1" title="Phones and computers that get a notification when you answer">
                <Smartphone className="size-3.5" /> {pushDevices ? `Notifications on ${pushDevices} device${pushDevices === 1 ? "" : "s"}` : "No notifications turned on"}
              </span>
            </p>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          {thread.status === "done" ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => setStatus("progress")}><RotateCcw /> Reopen</Button>
          ) : (
            <Button type="button" variant="outline" disabled={busy} onClick={() => setStatus("done")}><Check /> Mark as done</Button>
          )}
          <Button type="button" variant="destructive" disabled={busy} onClick={() => setAsking(true)}><Trash2 /> Delete</Button>
        </div>
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogMedia className="bg-destructive/10 text-destructive"><Trash2 /></AlertDialogMedia>
              <AlertDialogTitle>Delete this conversation?</AlertDialogTitle>
              <AlertDialogDescription>
                “{thread.title}” and {messages.length === 1 ? "its message" : `all ${messages.length} messages`} are deleted for the team and for the customer. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={remove}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </header>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {thread.linked && <p className="rounded-lg bg-slate-50 px-3 py-2 text-[13px] text-slate-700 dark:bg-white/5 dark:text-slate-300">About: {thread.linked}</p>}
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.fromTeam ? "items-end" : "items-start"}`}>
            <p className="mb-0.5 text-[11px] text-slate-500 dark:text-slate-400">{m.fromTeam ? `${m.authorName} · team` : m.authorName} · {when(m.createdAt)}</p>
            <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm ${m.fromTeam
              ? "rounded-br-md bg-brand-700 text-white"
              : "rounded-bl-md border border-slate-200 bg-white text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-slate-100"}`}>{m.body}</p>
          </div>
        ))}
        {seen && <p className="flex items-center justify-end gap-1 text-[11px] text-slate-500 dark:text-slate-400"><CheckCheck className="size-3.5" /> Seen by the customer</p>}
        {clientTyping && <TypingDots text={`${typing.name} is typing…`} />}
      </div>

      {error && <p role="alert" className="mx-5 mb-2 flex items-center gap-2 text-sm text-red-700 dark:text-red-300"><AlertCircle className="size-4" /> {error}</p>}
      <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-white/5">
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); if (e.target.value) onTyping(id); }}
          onKeyDown={onKey}
          placeholder="Write an answer… (Enter sends, Shift+Enter for a new line)"
          aria-label="Answer"
          className={`${field} max-h-40 min-h-[44px] resize-y`}
        />
        <Button type="submit" size="lg" disabled={busy || !draft.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Send />} Send</Button>
      </form>
    </div>
  );
}

// ─── Start a conversation ───

function Compose({ sites, onSent, onCancel }: { sites: PortalSiteOption[]; onSent: (id: string) => void; onCancel: () => void }) {
  const [siteId, setSiteId] = useState(sites[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      onSent((await clientMessagesApi.start(siteId, title, text)).id);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex h-full flex-col gap-4 overflow-y-auto p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-950 dark:text-white">New message to a customer</h2>
        <button type="button" onClick={onCancel} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10" aria-label="Close"><X className="size-4" /></button>
      </div>
      {sites.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">No website is in the client portal yet. Make a client link first.</p>
      ) : (
        <>
          <label className="text-sm font-medium text-slate-800 dark:text-slate-200">Website
            <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className={`${field} mt-1`}>
              {sites.map((s) => <option key={s.id} value={s.id}>{s.name} ({host(s.url)})</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-800 dark:text-slate-200">Subject
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required className={`${field} mt-1`} placeholder="E.g. Your December report is ready" />
          </label>
          <label className="text-sm font-medium text-slate-800 dark:text-slate-200">Message
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} required className={`${field} mt-1 resize-y`} />
          </label>
          <p className="text-xs text-slate-500 dark:text-slate-400">The customer sees it in the portal under Questions, gets a notification on devices where they turned that on, and an email if they have not read it after 5 hours.</p>
          {error && <p role="alert" className="flex items-center gap-2 text-sm text-red-700 dark:text-red-300"><AlertCircle className="size-4" /> {error}</p>}
          <div><Button type="submit" size="lg" disabled={busy || !title.trim() || !text.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Send />} Send</Button></div>
        </>
      )}
    </form>
  );
}

// ─── The page ───

function ClientMessages() {
  const [threads, setThreads] = useState<ClientThread[] | null>(null);
  const [sites, setSites] = useState<PortalSiteOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("open");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [typing, setTyping] = useState<Typing>(null);
  const [live, setLive] = useState(false);
  const [alerts, setAlerts] = useState<NotificationPermission | "none">("none");
  const socketRef = useRef<Socket | null>(null);
  const selectedRef = useRef<string | null>(null);
  const threadsRef = useRef<ClientThread[]>([]);
  useEffect(() => { selectedRef.current = selected; threadsRef.current = threads ?? []; });

  const load = useCallback(async () => {
    try {
      const data = await clientMessagesApi.list();
      setThreads(data.threads);
      setSites(data.sites);
      setError(null);
      return data.threads;
    } catch (e) {
      setError(messageOf(e));
      return null;
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load().then((list) => {
      // Opened from a reminder email: /client-messages?thread=<id>
      const id = new URLSearchParams(window.location.search).get("thread");
      if (id && list?.some((t) => t.id === id)) setSelected(id);
    });
    if ("Notification" in window) setAlerts(Notification.permission);
  }, [load]);

  // Live updates.
  useEffect(() => {
    const token = authToken();
    if (!token) return undefined;
    const socket = io(`${realtimeUrl()}/team`, { auth: { token }, transports: ["websocket", "polling"] });
    socketRef.current = socket;
    let typingTimer: ReturnType<typeof setTimeout> | undefined;
    socket.on("connect", () => { setLive(true); load(); });
    socket.on("disconnect", () => setLive(false));
    socket.on("thread", async (event: { threadId: string; kind: string }) => {
      const list = await load();
      if (event.kind === "deleted") {
        // Deleted here or by a colleague: close it when it is open.
        setSelected((cur) => (cur === event.threadId ? null : cur));
        return;
      }
      window.dispatchEvent(new CustomEvent("client-thread-changed", { detail: event.threadId }));
      if (event.kind !== "message" && event.kind !== "new") return;
      const t = list?.find((x) => x.id === event.threadId);
      if (!t || t.lastFromTeam) return;
      setTyping((cur) => (cur?.threadId === event.threadId ? null : cur));
      // A customer wrote: a desktop alert when this conversation is not in front of you.
      if ((document.hidden || selectedRef.current !== t.id) && "Notification" in window && Notification.permission === "granted") {
        const n = new Notification(`${t.siteName}: ${t.title}`, { body: `${t.lastAuthor}: ${t.lastText}`.slice(0, 200), tag: `client-thread-${t.id}`, icon: "/icon-192.png" });
        n.onclick = () => { window.focus(); setSelected(t.id); setComposing(false); n.close(); };
      }
    });
    socket.on("typing", (event: { threadId: string; from: "client" | "team"; name: string }) => {
      setTyping(event);
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => setTyping(null), 4000);
    });
    return () => { clearTimeout(typingTimer); socket.close(); socketRef.current = null; };
  }, [load]);

  const typingSent = useRef(0);
  const sendTyping = useCallback((threadId: string) => {
    if (!socketRef.current?.connected || Date.now() - typingSent.current < 2000) return;
    typingSent.current = Date.now();
    socketRef.current.emit("typing", { threadId });
  }, []);
  const refresh = useCallback(() => { load(); }, [load]);

  const turnOnAlerts = async () => setAlerts(await Notification.requestPermission());

  const count = (id: Tab) => threads?.filter(TABS.find((t) => t.id === id)!.match).length ?? 0;
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const match = TABS.find((t) => t.id === tab)!.match;
    return (threads ?? []).filter(match).filter((t) => !q || `${t.title} ${t.siteName} ${t.lastText} ${t.lastAuthor}`.toLowerCase().includes(q));
  }, [threads, tab, search]);
  const unreadTotal = threads?.reduce((n, t) => n + t.unread, 0) ?? 0;

  return (
    <>
      <PageHeader />

      {error && (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-400/20 dark:bg-red-400/10 dark:text-red-200">
          <AlertCircle className="size-4 shrink-0" /> {error}
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${live ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`} /> {live ? "Live" : "Connecting…"}
          </span>
          {unreadTotal > 0 && <span className="font-medium text-brand-800 dark:text-brand-200">{unreadTotal} unread</span>}
          {alerts === "default" && (
            <button type="button" onClick={turnOnAlerts} className="inline-flex items-center gap-1 font-medium text-brand-800 hover:underline dark:text-brand-200">
              <Bell className="size-4" /> Turn on desktop alerts
            </button>
          )}
          {alerts === "granted" && <span className="inline-flex items-center gap-1"><Bell className="size-4" /> Desktop alerts on</span>}
        </div>
        <Button type="button" size="lg" onClick={() => { setComposing(true); setSelected(null); }}><Plus /> New message</Button>
      </div>

      <div className={`${card} grid h-[calc(100vh-22rem)] min-h-[480px] grid-cols-1 overflow-hidden lg:grid-cols-[300px_1fr] xl:grid-cols-[340px_1fr]`}>
        <aside className={`min-h-0 min-w-0 flex-col border-slate-100 lg:flex lg:border-r dark:border-white/5 ${selected || composing ? "hidden" : "flex"}`}>
          <div className="space-y-3 border-b border-slate-100 p-3 dark:border-white/5">
            <div role="tablist" aria-label="Show" className="flex flex-wrap gap-1">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                  className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors ${tab === t.id ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"}`}>
                  {t.label} <span className="tabular-nums opacity-70">{count(t.id)}</span>
                </button>
              ))}
            </div>
            <label className="relative block">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search website, subject or message" aria-label="Search" className={`${field} pl-8`} />
            </label>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {!threads ? (
              !error && <li className="flex items-center gap-2 p-4 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="size-4 animate-spin" /> Loading…</li>
            ) : shown.length === 0 ? (
              <li className="p-6 text-center text-sm text-slate-600 dark:text-slate-400">
                <MessagesSquare className="mx-auto mb-2 size-6 text-slate-400" />
                {tab === "waiting" ? "Nobody is waiting for an answer." : "Nothing here."}
              </li>
            ) : shown.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => { setSelected(t.id); setComposing(false); }}
                  className={`w-full border-b border-slate-100 px-4 py-3 text-left transition-colors dark:border-white/5 ${selected === t.id ? "bg-brand-50/70 dark:bg-brand-400/10" : "hover:bg-slate-50 dark:hover:bg-white/5"}`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">{t.siteName}</span>
                    <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">{ago(t.lastAt)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={`truncate text-sm ${t.unread ? "font-semibold text-slate-950 dark:text-white" : "font-medium text-slate-800 dark:text-slate-200"}`}>{t.title}</span>
                    {t.unread > 0 && <span className="shrink-0 rounded-full bg-brand-700 px-1.5 text-[11px] font-semibold text-white">{t.unread}</span>}
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] text-slate-600 dark:text-slate-400">
                      {typing?.threadId === t.id && typing.from === "client" ? <em>typing…</em> : <>{t.lastFromTeam ? "You: " : `${t.lastAuthor}: `}{t.lastText}</>}
                    </span>
                    <StatusBadge status={t.status} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <section className={`h-full min-h-0 overflow-hidden ${selected || composing ? "block" : "hidden lg:block"}`}>
          {composing ? (
            <Compose sites={sites} onCancel={() => setComposing(false)} onSent={(id) => { setComposing(false); setSelected(id); load(); }} />
          ) : selected ? (
            <Conversation key={selected} id={selected} typing={typing} onTyping={sendTyping} onChanged={refresh} onDeleted={() => { setSelected(null); refresh(); }} onBack={() => setSelected(null)} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-sm text-slate-600 dark:text-slate-400">
              <MessagesSquare className="size-8 text-slate-300 dark:text-slate-600" />
              <p className="font-medium text-slate-900 dark:text-white">Choose a conversation</p>
              <p className="max-w-sm">Questions customers ask in the client portal show up here live. When a customer waits 5 hours for an answer, the info mailbox gets an email.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

export default function ClientMessagesPage() {
  return (
    <RequireAuth>
      <DashboardLayout>
        <ClientMessages />
      </DashboardLayout>
    </RequireAuth>
  );
}
