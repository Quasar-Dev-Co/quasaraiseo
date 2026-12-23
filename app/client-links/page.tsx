"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, Copy, ExternalLink, Link2, Loader2, Mail, PowerOff, ShieldAlert, Trash2, type LucideIcon } from "lucide-react";

import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { PageHeader } from "@/components/dashboard/page-header";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle,
} from "@/components/ui/shadcn-alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import { clientLinksApi, type ClientLink, type LinkWebsite } from "@/lib/client-links-api";

// Admin only: make a link to a customer's results and email it. The customer
// opens it in the client portal without a login.

const DURATIONS = [
  { label: "30 days", days: 30 },
  { label: "90 days", days: 90 },
  { label: "1 year", days: 365 },
  { label: "No end date", days: null },
];

const field =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-400/20 disabled:opacity-60 dark:border-white/10 dark:bg-slate-800 dark:text-white";
const label = "mb-1.5 block text-[13px] font-medium text-slate-700 dark:text-slate-300";
const card = "rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/50";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

function CopyButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("Copy this link:", url);
    }
  };
  return (
    <Button type="button" size="lg" variant="outline" onClick={copy}>
      {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
    </Button>
  );
}

// What a button asks before it acts.
type Ask = { icon: LucideIcon; title: string; text: string; action: string; danger?: boolean; run: () => Promise<unknown> };

function LinkRow({ link, canSend, onError, onDone }: { link: ClientLink; canSend: boolean; onError: (text: string) => void; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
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
  const send = () =>
    setAsk({ icon: Mail, title: "Email this link?", text: `${link.name} gets the link to the results of ${link.siteName} at ${link.email}.`, action: "Send email", run: () => clientLinksApi.send(link.id) });
  const toggle = () =>
    link.active
      ? setAsk({ icon: PowerOff, title: "Turn off this link?", text: `The link of ${link.name} stops working right away. You can turn it on again later.`, action: "Turn off", danger: true, run: () => clientLinksApi.setActive(link.id, false) })
      : act(() => clientLinksApi.setActive(link.id, true));
  const remove = () =>
    setAsk({ icon: Trash2, title: "Delete this link?", text: `The link of ${link.name} (${link.email}) is removed for good. This cannot be undone.`, action: "Delete", danger: true, run: () => clientLinksApi.remove(link.id) });
  const Shown = ask?.icon ?? Mail;

  const status = link.usable ? "Works" : link.active ? "Expired" : "Off";
  const facts = [
    link.sentAt ? `Emailed ${day(link.sentAt)}` : "Not emailed",
    link.openedAt ? `Opened ${link.opens}×, last ${day(link.openedAt)}` : "Not opened yet",
    link.expiresAt ? `${link.active && !link.usable ? "Expired" : "Works until"} ${day(link.expiresAt)}` : "No end date",
  ];
  return (
    <li className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-950 dark:text-white">
          {link.siteName}
          <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${link.usable ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"}`}>{status}</span>
        </p>
        <p className="mt-0.5 break-words text-[13px] text-slate-700 dark:text-slate-300">{link.name} · {link.email}</p>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{facts.join(" · ")}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {link.usable && (
          <>
            <CopyButton url={link.url} />
            <Button type="button" size="lg" variant="outline" onClick={send} disabled={busy || !canSend}>
              <Mail /> {link.sentAt ? "Email again" : "Email"}
            </Button>
          </>
        )}
        {(link.usable || !link.active) && (
          <Button type="button" size="lg" variant={link.active ? "destructive" : "outline"} onClick={toggle} disabled={busy}>
            {link.active ? "Turn off" : "Turn on"}
          </Button>
        )}
        {!link.usable && (
          <Button type="button" size="lg" variant="destructive" onClick={remove} disabled={busy}>
            <Trash2 /> Delete
          </Button>
        )}
      </div>
      <AlertDialog open={ask !== null} onOpenChange={(open) => { if (!open) setAsk(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className={ask?.danger ? "bg-destructive/10 text-destructive" : "bg-brand-50 text-brand-700 dark:bg-brand-400/10 dark:text-brand-300"}>
              <Shown />
            </AlertDialogMedia>
            <AlertDialogTitle>{ask?.title}</AlertDialogTitle>
            <AlertDialogDescription>{ask?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={ask?.danger ? "destructive" : "default"}
              onClick={() => { if (ask) act(ask.run); setAsk(null); }}
            >
              {ask?.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function ClientLinks() {
  const [links, setLinks] = useState<ClientLink[] | null>(null);
  const [canSend, setCanSend] = useState(true);
  const [websites, setWebsites] = useState<LinkWebsite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"send" | "create" | null>(null);
  const [made, setMade] = useState<{ url: string; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await clientLinksApi.list();
      setLinks(data.links);
      setCanSend(data.canSend);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
    clientLinksApi.websites().then(setWebsites, (e) => { setWebsites([]); setError(messageOf(e)); });
  }, [load]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const send = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "send";
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const website = websites?.find((w) => w.url === text("website"));
    if (!website) return;
    const input = {
      website, send, name: text("name"), email: text("email"),
      lang: text("lang") === "en" ? "en" as const : "nl" as const,
      days: text("days") ? Number(text("days")) : null,
    };
    setBusy(send ? "send" : "create");
    setMade(null);
    setError(null);
    try {
      const { url, emailed } = await clientLinksApi.create(input);
      form.reset();
      await load();
      setMade({ url, text: emailed ? `Emailed to ${input.email}.` : send ? "The link is ready, but the email could not be sent. Copy the link instead." : `The link for ${input.name} is ready.` });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader />

      {error && (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-400/20 dark:bg-red-400/10 dark:text-red-200">
          <AlertCircle className="size-4 shrink-0" /> {error}
        </p>
      )}

      <form onSubmit={submit} className={`${card} p-5`}>
        <h2 className="text-base font-semibold text-slate-950 dark:text-white">New link</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="sm:col-span-2 lg:col-span-1">
            <span className={label}>Website</span>
            <select name="website" required defaultValue="" disabled={!websites} className={field}>
              <option value="" disabled>{websites ? "Choose a website" : "Loading websites…"}</option>
              {websites?.map((w) => <option key={w.url} value={w.url}>{w.name}</option>)}
            </select>
          </label>
          <label>
            <span className={label}>Customer name</span>
            <input name="name" required maxLength={120} autoComplete="off" className={field} />
          </label>
          <label>
            <span className={label}>Customer email</span>
            <input name="email" type="email" required maxLength={255} autoComplete="off" className={field} />
          </label>
          <label>
            <span className={label}>Language</span>
            <select name="lang" defaultValue="nl" className={field}>
              <option value="nl">Dutch</option>
              <option value="en">English</option>
            </select>
          </label>
          <label>
            <span className={label}>Link works for</span>
            <select name="days" defaultValue="90" className={field}>
              {DURATIONS.map((d) => <option key={d.label} value={d.days ?? ""}>{d.label}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button type="submit" size="lg" value="send" disabled={!!busy || !canSend}>
            {busy === "send" ? <Loader2 className="animate-spin" /> : <Mail />} Create and email
          </Button>
          <Button type="submit" size="lg" variant="outline" value="create" disabled={!!busy}>
            {busy === "create" ? <Loader2 className="animate-spin" /> : <Link2 />} Only create link
          </Button>
        </div>
        <p className="mt-3 text-[13px] text-slate-600 dark:text-slate-400">
          {canSend
            ? "The customer sees only this website, and can ask questions and approve articles. Anyone who has the link can open it."
            : "Emailing is off: the client portal is not online yet, or email is not set up. You can still create and copy links."}
        </p>

        {made && (
          <div role="status" className="mt-4 rounded-lg border border-brand-200 bg-brand-50/60 p-4 dark:border-brand-400/20 dark:bg-brand-400/10">
            <p className="text-sm font-semibold text-slate-950 dark:text-white">{made.text}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 basis-64 break-all rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200">{made.url}</code>
              <CopyButton url={made.url} />
              <a href={made.url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
                <ExternalLink className="size-4" /> Open
              </a>
            </div>
          </div>
        )}
      </form>

      <h2 className="mb-3 mt-8 text-base font-semibold text-slate-950 dark:text-white">Your links</h2>
      {!links ? (
        !error && <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="size-4 animate-spin" /> Loading links…</p>
      ) : links.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">No links yet. Make the first one above.</p>
      ) : (
        <ul className={`${card} divide-y divide-slate-100 dark:divide-white/5`}>
          {links.map((link) => <LinkRow key={link.id} link={link} canSend={canSend} onError={setError} onDone={load} />)}
        </ul>
      )}
    </>
  );
}

export default function ClientLinksPage() {
  const { user } = useAuth();
  return (
    <RequireAuth>
      <DashboardLayout>
        {user && user.role !== "super" ? (
          <div className="mx-auto mt-16 max-w-md text-center">
            <ShieldAlert className="mx-auto size-8 text-slate-400" />
            <h1 className="mt-3 text-lg font-semibold text-slate-950 dark:text-white">Only admins can open Client links</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Ask an admin to send a customer their results.</p>
          </div>
        ) : (
          <ClientLinks />
        )}
      </DashboardLayout>
    </RequireAuth>
  );
}
