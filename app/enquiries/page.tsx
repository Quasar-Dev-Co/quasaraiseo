"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { AlertCircle, Bell, Check, Globe, Inbox, Loader2, Mail, RotateCcw, Trash2 } from "lucide-react";

import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { PageHeader } from "@/components/dashboard/page-header";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle,
} from "@/components/ui/shadcn-alert-dialog";
import { authToken, realtimeUrl } from "@/lib/client-messages-api";
import { enquiriesApi, type Enquiry } from "@/lib/enquiries-api";

// People who opened the client portal without a link and left their details. They are also
// emailed to our own mailbox; here the whole team can see them and mark them done. The list is
// live (Socket.IO /team): new enquiries and changes by colleagues show up by themselves.

const card = "rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/50";
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
/** Visitors type "company.nl" or a full address; both open as a link. */
const siteLink = (text: string) => (/^https?:\/\//i.test(text) ? text : `https://${text}`);
const looksLikeSite = (text: string) => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(text);

const TABS = [
  { id: "new", label: "New" },
  { id: "done", label: "Done" },
  { id: "all", label: "All" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function EnquiryRow({ enquiry, onError, onDone }: { enquiry: Enquiry; onError: (text: string) => void; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const done = enquiry.status === "done";
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      await onDone();
    } catch (e) {
      onError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const reply = `mailto:${enquiry.email}?subject=${encodeURIComponent(enquiry.lang === "en" ? "Your QuasarAISEO enquiry" : "Uw aanvraag bij QuasarAISEO")}`;

  return (
    <li className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-950 dark:text-white">
          {enquiry.name || enquiry.email}
          <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${done ? "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300" : "bg-brand-50 text-brand-800 dark:bg-brand-400/10 dark:text-brand-200"}`}>
            {done ? "Done" : "New"}
          </span>
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-slate-700 dark:text-slate-300">
          <a href={`mailto:${enquiry.email}`} className="break-all hover:underline">{enquiry.email}</a>
          {enquiry.website && (looksLikeSite(enquiry.website) ? (
            <a href={siteLink(enquiry.website)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 break-all hover:underline">
              <Globe className="size-3.5 shrink-0" /> {enquiry.website}
            </a>
          ) : (
            <span className="break-all">{enquiry.website}</span>
          ))}
        </p>
        {enquiry.message && (
          <p className="mt-2 max-w-2xl whitespace-pre-line break-words rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800 dark:bg-white/5 dark:text-slate-200">{enquiry.message}</p>
        )}
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          {when(enquiry.createdAt)} · {enquiry.lang === "en" ? "English" : "Dutch"}
          {done && enquiry.doneAt && ` · Done ${when(enquiry.doneAt)}${enquiry.doneBy ? ` by ${enquiry.doneBy}` : ""}`}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <a href={reply} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-sm font-medium hover:bg-muted dark:border-input dark:bg-input/30 dark:hover:bg-input/50">
          <Mail className="size-4" /> Reply
        </a>
        <Button type="button" size="lg" variant={done ? "outline" : "default"} disabled={busy} onClick={() => act(() => enquiriesApi.setDone(enquiry.id, !done))}>
          {busy ? <Loader2 className="animate-spin" /> : done ? <RotateCcw /> : <Check />} {done ? "Mark as new" : "Mark as done"}
        </Button>
        <Button type="button" size="lg" variant="destructive" disabled={busy} onClick={() => setAsking(true)} aria-label={`Delete the enquiry of ${enquiry.email}`}>
          <Trash2 /> Delete
        </Button>
      </div>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive"><Trash2 /></AlertDialogMedia>
            <AlertDialogTitle>Delete this enquiry?</AlertDialogTitle>
            <AlertDialogDescription>The enquiry of {enquiry.name || enquiry.email} is removed for everyone. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { setAsking(false); act(() => enquiriesApi.remove(enquiry.id)); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function Enquiries() {
  const [enquiries, setEnquiries] = useState<Enquiry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("new");

  const [live, setLive] = useState(false);
  const [alerts, setAlerts] = useState<NotificationPermission | "none">("none");

  // Several changes can come in quickly: only the newest answer may change the list.
  const asked = useRef(0);
  const load = useCallback(async () => {
    const turn = ++asked.current;
    try {
      const { enquiries: list } = await enquiriesApi.list();
      if (turn === asked.current) {
        setEnquiries(list);
        setError(null);
      }
      return list;
    } catch (e) {
      if (turn === asked.current) setError(messageOf(e));
      return null;
    }
  }, []);
  const refresh = useCallback(async () => { await load(); }, [load]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
    if ("Notification" in window) setAlerts(Notification.permission);
    // Back on this tab (or the laptop woke up): make sure nothing was missed.
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  // Live updates.
  useEffect(() => {
    const token = authToken();
    if (!token) return undefined;
    const socket = io(`${realtimeUrl()}/team`, { auth: { token }, transports: ["websocket", "polling"] });
    // Also after the internet came back: fetch what came in meanwhile.
    socket.on("connect", () => { setLive(true); load(); });
    socket.on("disconnect", () => setLive(false));
    socket.on("enquiry", async (event: { id: string; kind: "new" | "status" | "deleted" }) => {
      const list = await load();
      if (event.kind !== "new") return;
      const e = list?.find((x) => x.id === event.id);
      // A desktop alert when this page is not in front of you.
      if (!e || (!document.hidden && document.hasFocus()) || !("Notification" in window) || Notification.permission !== "granted") return;
      const n = new Notification(`New enquiry: ${e.name || e.email}`, { body: (e.message || e.website || e.email).slice(0, 200), tag: `enquiry-${e.id}`, icon: "/icon-192.png" });
      n.onclick = () => { window.focus(); setTab("new"); n.close(); };
    });
    return () => { socket.close(); };
  }, [load]);

  const count = (id: Tab) => enquiries?.filter((e) => id === "all" || e.status === id).length ?? 0;
  const shown = enquiries?.filter((e) => tab === "all" || e.status === tab) ?? [];

  return (
    <>
      <PageHeader />

      {error && (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-400/20 dark:bg-red-400/10 dark:text-red-200">
          <AlertCircle className="size-4 shrink-0" /> {error}
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${live ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`} /> {live ? "Live" : "Connecting…"}
        </span>
        {alerts === "default" && (
          <button type="button" onClick={async () => setAlerts(await Notification.requestPermission())} className="inline-flex items-center gap-1 font-medium text-brand-800 hover:underline dark:text-brand-200">
            <Bell className="size-4" /> Turn on desktop alerts
          </button>
        )}
        {alerts === "granted" && <span className="inline-flex items-center gap-1"><Bell className="size-4" /> Desktop alerts on</span>}
      </div>

      <div role="tablist" aria-label="Show" className="mb-4 inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-slate-900/50">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${tab === t.id ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"}`}
          >
            {t.label} <span className="tabular-nums opacity-70">{count(t.id)}</span>
          </button>
        ))}
      </div>

      {!enquiries ? (
        !error && <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="size-4 animate-spin" /> Loading enquiries…</p>
      ) : shown.length === 0 ? (
        <div className={`${card} px-5 py-10 text-center`}>
          <Inbox className="mx-auto size-7 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-900 dark:text-white">{tab === "new" ? "No new enquiries" : "Nothing here"}</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">When someone opens the client portal without a link and leaves their details, it shows up here and in the info mailbox.</p>
        </div>
      ) : (
        <ul className={`${card} divide-y divide-slate-100 dark:divide-white/5`}>
          {shown.map((e) => <EnquiryRow key={e.id} enquiry={e} onError={setError} onDone={refresh} />)}
        </ul>
      )}
    </>
  );
}

export default function EnquiriesPage() {
  return (
    <RequireAuth>
      <DashboardLayout>
        <Enquiries />
      </DashboardLayout>
    </RequireAuth>
  );
}
