"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, ChevronDown, Copy, ExternalLink, Folder, FolderOpen, Link2, Loader2, Mail, Pencil, PowerOff, Trash2, UserPlus, type LucideIcon } from "lucide-react";

import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { PageHeader } from "@/components/dashboard/page-header";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle,
} from "@/components/ui/shadcn-alert-dialog";
import { clientLinksApi, MAX_WEBSITES, type Client, type ClientLink, type ClientProfile, type LinkWebsite } from "@/lib/client-links-api";

// Everyone signed in: save a customer once, then tick their websites and send one email. The customer
// opens the link in the client portal without a login and sees all their websites.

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
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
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

function AskDialog({ ask, close, act }: { ask: Ask | null; close: () => void; act: (action: () => Promise<unknown>) => void }) {
  const Shown = ask?.icon ?? Mail;
  return (
    <AlertDialog open={ask !== null} onOpenChange={(open) => { if (!open) close(); }}>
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
            onClick={() => { if (ask) act(ask.run); close(); }}
          >
            {ask?.action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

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
      <AskDialog ask={ask} close={() => setAsk(null)} act={act} />
    </li>
  );
}

function MadeLink({ made }: { made: { url: string; text: string } }) {
  return (
    <div role="status" className="mt-4 rounded-lg border border-brand-200 bg-brand-50/60 p-4 dark:border-brand-400/20 dark:bg-brand-400/10">
      <p className="break-words text-sm font-semibold text-slate-950 dark:text-white">{made.text}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 basis-64 break-all rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200">{made.url}</code>
        <CopyButton url={made.url} />
        <a href={made.url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">
          <ExternalLink className="size-4" /> Open
        </a>
      </div>
    </div>
  );
}

/** Name, email and language: for a new client and for changing one. */
function ProfileFields({ client }: { client?: Client }) {
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <label>
        <span className={label}>Customer name</span>
        <input name="name" required maxLength={120} autoComplete="off" defaultValue={client?.name} className={field} />
      </label>
      <label>
        <span className={label}>Customer email</span>
        <input name="email" type="email" required maxLength={255} autoComplete="off" defaultValue={client?.email} className={field} />
      </label>
      <label>
        <span className={label}>Language</span>
        <select name="lang" defaultValue={client?.lang ?? "nl"} className={field}>
          <option value="nl">Dutch</option>
          <option value="en">English</option>
        </select>
      </label>
    </div>
  );
}

const profileOf = (form: HTMLFormElement): ClientProfile => {
  const data = new FormData(form);
  const text = (key: string) => String(data.get(key) ?? "").trim();
  return { name: text("name"), email: text("email"), lang: text("lang") === "en" ? "en" : "nl" };
};

type Shared = { canSend: boolean; onError: (text: string | null) => void; onDone: () => Promise<void> };

/** Tick websites, then make their links and send one email. */
function AddWebsites({ client, websites, canSend, onError, onDone }: { client: Client; websites: LinkWebsite[] | null } & Shared) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [busy, setBusy] = useState<"send" | "create" | null>(null);
  const [made, setMade] = useState<{ url: string; text: string } | null>(null);
  const linked = new Map(client.links.filter((l) => l.usable).map((l) => [l.siteUrl, l]));
  const isNew = (w: LinkWebsite) => !linked.has(w.url);
  const chosen = websites?.filter((w) => isNew(w) && ticked.includes(w.url)) ?? [];

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!chosen.length) return;
    const send = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "send";
    const days = String(new FormData(event.currentTarget).get("days") ?? "");
    // The link opens the websites they already have as well, so the email names those too.
    const already = (websites ?? []).filter((w) => !isNew(w)).slice(0, Math.max(0, MAX_WEBSITES - chosen.length));
    setBusy(send ? "send" : "create");
    setMade(null);
    onError(null);
    try {
      const r = await clientLinksApi.sendWebsites(client.id, { websites: [...chosen, ...already], days: days ? Number(days) : null, send });
      const counts = r.created.length
        ? `${many(r.created.length, "link")} created${r.skipped.length ? `, ${r.skipped.length} already existed` : ""}.`
        : "No new links: these websites already had one.";
      setTicked([]);
      await onDone();
      setMade({ url: r.url, text: `${counts}${r.emailed ? ` Emailed to ${client.email}.` : send ? " The email could not be sent. Copy the link instead." : ""}` });
    } catch (e) {
      onError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <form onSubmit={submit} className="border-t border-slate-100 px-5 py-4 dark:border-white/10">
      <fieldset disabled={!!busy}>
        <legend className="text-sm font-semibold text-slate-950 dark:text-white">Add websites</legend>
        {!websites ? (
          <p className="mt-2 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="size-4 animate-spin" /> Loading websites…</p>
        ) : (
          <ul className="mt-2 grid max-h-80 gap-x-4 overflow-y-auto rounded-lg border border-slate-200 p-1.5 sm:grid-cols-2 dark:border-white/10">
            {websites.map((w) => {
              const link = linked.get(w.url);
              return (
                <li key={w.url} className="min-w-0">
                  <label className={`flex items-start gap-2.5 rounded-md px-2 py-2 text-sm ${link ? "text-slate-500 dark:text-slate-400" : "cursor-pointer text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"}`}>
                    <input type="checkbox" checked={!!link || ticked.includes(w.url)} disabled={!!link} className="mt-0.5 size-4 shrink-0 accent-brand-700"
                      onChange={(e) => setTicked(e.target.checked ? [...ticked, w.url] : ticked.filter((url) => url !== w.url))} />
                    <span className="min-w-0 break-words">{w.name}{link && <span className="block text-xs">{link.sentAt ? "Already sent" : "Already has a link, not emailed"}</span>}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="w-full sm:w-44">
            <span className={label}>Links work for</span>
            <select name="days" defaultValue="90" className={field}>
              {DURATIONS.map((d) => <option key={d.label} value={d.days ?? ""}>{d.label}</option>)}
            </select>
          </label>
          <Button type="submit" size="lg" value="send" className="h-10" disabled={!chosen.length || !canSend}>
            {busy === "send" ? <Loader2 className="animate-spin" /> : <Mail />} Create and email
          </Button>
          <Button type="submit" size="lg" variant="outline" value="create" className="h-10" disabled={!chosen.length}>
            {busy === "create" ? <Loader2 className="animate-spin" /> : <Link2 />} Only create links
          </Button>
        </div>
      </fieldset>
      <p className="mt-3 text-[13px] text-slate-600 dark:text-slate-400">
        {!canSend
          ? "Emailing is off: the client portal is not online yet, or email is not set up. You can still create and copy links."
          : websites?.length && !websites.some(isNew)
            ? "This client already has a link for every website. Use the email button of a link above to send it."
            : "The client gets one email that names every ticked website. Its link opens them all, without a login. Anyone who has the link can open it."}
      </p>
      {made && client.links.some((l) => l.usable && l.url === made.url) && <MadeLink made={made} />}
    </form>
  );
}

function ClientFolder({ client, websites, open, onToggle, ...shared }: { client: Client; websites: LinkWebsite[] | null; open: boolean; onToggle: () => void } & Shared) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const { onError, onDone, canSend } = shared;
  const working = client.links.filter((l) => l.usable);
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    onError(null);
    try {
      await action();
      await onDone();
      setEditing(false);
    } catch (e) {
      onError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const profile = profileOf(event.currentTarget);
    act(() => clientLinksApi.updateClient(client.id, profile));
  };
  const remove = () =>
    setAsk({ icon: Trash2, title: "Delete this client?", text: `${client.name} (${client.email}) and ${client.links.length ? `their ${many(client.links.length, "link")} that no longer work` : "their profile"} are removed for good. This cannot be undone.`, action: "Delete", danger: true, run: () => clientLinksApi.removeClient(client.id) });
  return (
    <li className={card}>
      <h3>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`client-${client.id}`}
          className="flex w-full items-center gap-3 rounded-xl px-5 py-4 text-left outline-none hover:bg-slate-50 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-white/5">
          <span className="shrink-0 text-slate-500 dark:text-slate-400">{open ? <FolderOpen className="size-5" /> : <Folder className="size-5" />}</span>
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm font-semibold text-slate-950 dark:text-white">{client.name}</span>
            <span className="mt-0.5 block break-words text-[13px] text-slate-600 dark:text-slate-400">
              {client.email} · {client.lang === "en" ? "English" : "Dutch"} · {many(new Set(working.map((l) => l.siteId)).size, "website")}
            </span>
          </span>
          <ChevronDown className={`size-4 shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      </h3>
      {open && (
        <div id={`client-${client.id}`} className="border-t border-slate-100 dark:border-white/10">
          {editing ? (
            <form onSubmit={save} className="border-b border-slate-100 px-5 py-4 dark:border-white/10">
              <p className="text-sm font-semibold text-slate-950 dark:text-white">Edit client</p>
              <ProfileFields client={client} />
              <p className="mt-3 text-[13px] text-slate-600 dark:text-slate-400">A new email address is also used for this client&apos;s links. Links they already have keep working.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="submit" size="lg" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Check />} Save</Button>
                <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3 dark:border-white/10">
              <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => setEditing(true)}><Pencil /> Edit client</Button>
              <Button type="button" size="lg" variant="destructive" disabled={busy || working.length > 0} onClick={remove}><Trash2 /> Delete client</Button>
              {working.length > 0 && <span className="text-[13px] text-slate-600 dark:text-slate-400">To delete this client, turn off their links first.</span>}
            </div>
          )}
          {client.links.length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-600 dark:text-slate-400">No links yet. Tick the websites of this client below.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/5">
              {client.links.map((link) => <LinkRow key={link.id} link={link} canSend={canSend} onError={onError} onDone={onDone} />)}
            </ul>
          )}
          <AddWebsites client={client} websites={websites} {...shared} />
        </div>
      )}
      <AskDialog ask={ask} close={() => setAsk(null)} act={act} />
    </li>
  );
}

function ClientLinks() {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [canSend, setCanSend] = useState(true);
  const [websites, setWebsites] = useState<LinkWebsite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await clientLinksApi.clients();
      setClients(data.clients);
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

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const client = await clientLinksApi.createClient(profileOf(form));
      form.reset();
      await load();
      setOpen((ids) => [...ids, client.id]);
      setNotice(`${client.name} is saved. No email was sent yet: tick their websites in the folder below.`);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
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

      <form onSubmit={create} className={`${card} p-5`}>
        <h2 className="text-base font-semibold text-slate-950 dark:text-white">New client</h2>
        <ProfileFields />
        <div className="mt-5">
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <UserPlus />} Create client
          </Button>
        </div>
        {notice && <p role="status" className="mt-3 text-sm font-medium text-slate-900 dark:text-white">{notice}</p>}
      </form>

      <h2 className="mb-3 mt-8 text-base font-semibold text-slate-950 dark:text-white">Your clients</h2>
      {!clients ? (
        !error && <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="size-4 animate-spin" /> Loading clients…</p>
      ) : clients.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">No clients yet. Make the first one above.</p>
      ) : (
        <ul className="space-y-3">
          {clients.map((c) => (
            <ClientFolder key={c.id} client={c} websites={websites} canSend={canSend} onError={setError} onDone={load} open={open.includes(c.id)}
              onToggle={() => setOpen((ids) => (ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id]))} />
          ))}
        </ul>
      )}
    </>
  );
}

export default function ClientLinksPage() {
  return (
    <RequireAuth>
      <DashboardLayout>
        <ClientLinks />
      </DashboardLayout>
    </RequireAuth>
  );
}
