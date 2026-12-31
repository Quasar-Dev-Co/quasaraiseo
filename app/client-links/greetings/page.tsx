"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, ImageIcon, Loader2, Mail, PartyPopper, RefreshCw, Send, Sparkles, X } from "lucide-react";

import { RequireAuth } from "@/components/auth/require-auth";
import { AskDialog, card, ClientLinksNav, field, label, many, messageOf, type Ask } from "@/components/client-links/shared";
import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { greetingsApi, type Greeting, type GreetingItem, type GreetingList, type SendAllResult } from "@/lib/greetings-api";

// A greeting card for every client website: make the image, then show it in the client's portal,
// email it, or both. Everyone signed in, like Client links.

const AT_ONCE = 2; // images made at the same time by "Generate all missing", like the blog images
const POLL_MS = 5000;

const keyOf = (item: GreetingItem) => `${item.clientId} ${item.siteId}`;
const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const moment = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const today = () => new Date().toLocaleDateString("en-CA");
const language = (lang: "nl" | "en") => (lang === "en" ? "English" : "Dutch");

const alertBox = "flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800 dark:border-red-400/20 dark:bg-red-400/10 dark:text-red-200";
const quiet = "text-[13px] text-slate-600 dark:text-slate-400";

const FACTS = {
  branding: "Name, logo and colour come from the brand profile.",
  website: "Name, logo and colour come from the website.",
  name: "Site info could not be read — image uses name only.",
};

function portalStatus(g: Greeting) {
  if (!g.showOnPortal) return "Not on the portal";
  if (g.visible) return `Shown on portal until ${day(g.showUntil)}`;
  return g.showUntil < today() ? `Not shown any more: the last day was ${day(g.showUntil)}` : `Shown on portal from ${day(g.showFrom)}`;
}

type CardProps = {
  item: GreetingItem;
  canSend: boolean;
  making: boolean;
  onGenerate: (item: GreetingItem, more?: { refreshSiteInfo?: boolean; name?: string }) => Promise<void>;
  onChange: (item: GreetingItem, greeting: Greeting) => void;
  onReload: () => Promise<void>;
};

function GreetingCard({ item, canSend, making, onGenerate, onChange, onReload }: CardProps) {
  const g = item.greeting;
  const [busy, setBusy] = useState<"email" | "both" | "portal" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  // Null: not edited, so a newer text from the server shows.
  const [text, setText] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const ready = !!g?.imageUrl;
  const generating = making || !!g?.generating;
  const locked = generating || !!busy;
  const edited = text !== null && !!g && text.trim() !== g.message;

  const act = async (what: NonNullable<typeof busy>, run: () => Promise<unknown>) => {
    setBusy(what);
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(messageOf(e));
      // Someone else may have sent or changed it in the meantime.
      await onReload();
    } finally {
      setBusy(null);
    }
  };
  const generate = async (more?: { refreshSiteInfo?: boolean; name?: string }) => {
    setError(null);
    try {
      await onGenerate(item, more);
      setName(null);
    } catch (e) {
      setError(messageOf(e));
    }
  };
  const newImage = (more?: { refreshSiteInfo?: boolean; name?: string }) =>
    ready
      ? setAsk({ icon: RefreshCw, title: "Make a new image?", text: `The new image for ${item.siteName} replaces this one, also in the portal. This takes about a minute.`, action: "Make new image", run: () => generate(more) })
      : generate(more);
  const update = (what: "portal" | "save", input: Parameters<typeof greetingsApi.update>[1]) =>
    act(what, async () => { if (g) onChange(item, await greetingsApi.update(g.id, input)); });
  const email = (both: boolean) => {
    if (!g) return;
    const again = !!g.emailSentAt;
    setAsk({
      icon: both ? Send : Mail,
      title: again ? "Send it again?" : both ? "Send email and show on portal?" : "Send this greeting?",
      text: `${again ? `Already sent on ${moment(g.emailSentAt!)} to ${g.emailSentTo}. ` : ""}${item.clientName} gets the greeting for ${item.siteName} at ${item.email}.${both ? " It also shows at the top of their portal." : ""}`,
      action: again ? "Send again" : both ? "Send both" : "Send email",
      run: () => act(both ? "both" : "email", async () => {
        if (both && !g.showOnPortal) onChange(item, await greetingsApi.update(g.id, { showOnPortal: true }));
        onChange(item, await greetingsApi.sendEmail(g.id, again));
      }),
    });
  };

  return (
    <li className={`${card} flex min-w-0 flex-col overflow-hidden`}>
      <div className="relative aspect-[1200/630] border-b border-slate-100 bg-slate-100 dark:border-white/10 dark:bg-slate-800/60">
        {ready ? (
          // eslint-disable-next-line @next/next/no-img-element -- made and served by our own backend, already the right size
          <img src={g.imageUrl!} alt={`Greeting for ${item.siteName}`} width={1200} height={630} loading="lazy" className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center p-4 text-center text-sm text-slate-600 dark:text-slate-400">
            <span><ImageIcon className="mx-auto mb-2 size-6" />No image yet</span>
          </div>
        )}
        {generating && (
          <div role="status" className="absolute inset-0 grid place-items-center bg-slate-950/70 p-4 text-center text-sm font-medium text-white">
            <span><Loader2 className="mx-auto mb-2 size-6 animate-spin motion-reduce:animate-none" />Making the image. This takes about a minute.</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold text-slate-950 dark:text-white">{item.siteName}</h3>
          <p className="mt-0.5 break-words text-[13px] text-slate-700 dark:text-slate-300">{item.clientName} · {item.email} · {language(item.lang)}</p>
          {g && ready && (
            <ul className={`mt-2 space-y-1 break-words ${quiet}`}>
              <li>{portalStatus(g)}</li>
              <li>{g.emailSentAt ? `Emailed ${moment(g.emailSentAt)} to ${g.emailSentTo}` : "Not sent yet"}</li>
              {g.lang !== item.lang && <li className="font-medium text-amber-800 dark:text-amber-200">The image is in {language(g.lang)}, but this client reads {language(item.lang)}. Regenerate it.</li>}
            </ul>
          )}
          {!item.hasLink && <p className="mt-2 text-[13px] font-medium text-amber-800 dark:text-amber-200">This client has no working link for this website, so they cannot open the portal. Turn their link on, or make a new one, under Clients and links.</p>}
        </div>

        {(error || g?.error) && !generating && (
          <p role="alert" className={alertBox}><AlertCircle className="mt-0.5 size-4 shrink-0" /><span className="min-w-0 break-words">{error ?? `The last image could not be made: ${g!.error}`}</span></p>
        )}

        {g && ready && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-white/10">
              <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-slate-900 dark:text-white">
                <Switch checked={g.showOnPortal} disabled={locked} onCheckedChange={(on) => update("portal", { showOnPortal: on })} />
                <span>Show on portal: {g.showOnPortal ? "ON" : "OFF"}</span>
              </label>
              <label className={`flex items-center gap-2 ${quiet}`}>
                until
                <input type="date" key={g.showUntil} defaultValue={g.showUntil} disabled={locked} aria-label="Show on portal until"
                  onBlur={(e) => { if (e.target.value && e.target.value !== g.showUntil) update("portal", { showUntil: e.target.value }); }} className={`${field} h-9 w-auto`} />
              </label>
            </div>

            <div>
              <label className="block">
                <span className={label}>Message under the image</span>
                <textarea rows={3} maxLength={1000} value={text ?? g.message} disabled={locked} onChange={(e) => setText(e.target.value)} className={`${field} h-auto resize-y py-2`} />
              </label>
              {edited && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button type="button" size="lg" disabled={locked || !text.trim()} onClick={() => update("save", { message: text.trim() }).then(() => setText(null))}>
                    {busy === "save" ? <Loader2 className="animate-spin" /> : <Check />} Save message
                  </Button>
                  <Button type="button" size="lg" variant="outline" disabled={locked} onClick={() => setText(null)}>Cancel</Button>
                  <span className={quiet}>Save it before you send.</span>
                </div>
              )}
            </div>

            <details className="group">
              <summary className="cursor-pointer text-[13px] font-medium text-slate-700 outline-none hover:text-slate-950 focus-visible:ring-3 focus-visible:ring-ring/50 dark:text-slate-300 dark:hover:text-white">Image details</summary>
              <div className="mt-3 space-y-3">
                {g.siteFacts && <p className={quiet}>{FACTS[g.siteFacts.source]}{g.siteFacts.source !== "name" && !g.siteFacts.logo ? " No usable logo was found." : ""}</p>}
                <label className="block">
                  <span className={label}>Name on the image</span>
                  <input value={name ?? g.siteFacts?.name ?? ""} maxLength={80} disabled={locked} onChange={(e) => setName(e.target.value)} className={field} />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="lg" variant="outline" disabled={locked || !name?.trim() || name.trim() === g.siteFacts?.name} onClick={() => newImage({ name: name!.trim() })}>Regenerate with this name</Button>
                  <Button type="button" size="lg" variant="outline" disabled={locked} onClick={() => newImage({ refreshSiteInfo: true })}>Refresh site info and regenerate</Button>
                </div>
              </div>
            </details>
          </>
        )}
        {g?.siteFacts?.source === "name" && ready && <p className="text-[13px] font-medium text-amber-800 dark:text-amber-200">{FACTS.name}</p>}

        <div className="mt-auto flex flex-wrap gap-2">
          <Button type="button" size="lg" variant={ready ? "outline" : "default"} disabled={locked} onClick={() => newImage()}>
            {generating ? <Loader2 className="animate-spin" /> : ready ? <RefreshCw /> : <Sparkles />} {ready ? "Regenerate" : "Generate"}
          </Button>
          {ready && (
            <>
              <Button type="button" size="lg" variant="outline" disabled={locked || edited || !canSend || !item.hasLink} onClick={() => email(false)}>
                {busy === "email" ? <Loader2 className="animate-spin" /> : <Mail />} {g?.emailSentAt ? "Email again" : "Send email"}
              </Button>
              <Button type="button" size="lg" disabled={locked || edited || !canSend || !item.hasLink} onClick={() => email(true)}>
                {busy === "both" ? <Loader2 className="animate-spin" /> : <Send />} Send both
              </Button>
            </>
          )}
        </div>
      </div>
      <AskDialog ask={ask} close={() => setAsk(null)} act={(run) => { void run(); }} />
    </li>
  );
}

const RESULT = {
  sent: { text: "Sent", tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200" },
  skipped: { text: "Skipped", tone: "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300" },
  failed: { text: "Failed", tone: "bg-red-50 text-red-800 dark:bg-red-400/10 dark:text-red-200" },
};

/** What needs attention first. */
const ORDER = ["failed", "sent", "skipped"];

function Summary({ result, close }: { result: SendAllResult; close: () => void }) {
  return (
    <section role="status" aria-label="Result" className={`${card} mt-4 p-5`}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-950 dark:text-white">{result.sent} sent, {result.skipped} skipped, {result.failed} failed</h2>
        <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={close}><X /></Button>
      </div>
      <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-white/5">
        {[...result.results].sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result)).map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-2 text-[13px] text-slate-700 dark:text-slate-300">
            <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${RESULT[r.result].tone}`}>{RESULT[r.result].text}</span>
            <span className="min-w-0 break-words"><b className="font-semibold text-slate-950 dark:text-white">{r.siteName}</b> · {r.clientName} · {r.email}{r.reason ? ` · ${r.reason}` : ""}{r.shown ? " · Now on the portal" : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Greetings() {
  const [data, setData] = useState<GreetingList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [making, setMaking] = useState<string[]>([]);
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendAllResult | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const occasion = useRef<string | undefined>(undefined);
  const stop = useRef(false);

  const load = useCallback(async () => {
    try {
      const list = await greetingsApi.list(occasion.current);
      setData(list);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);
  useEffect(() => {
    load();
    return () => { stop.current = true; };
  }, [load]);

  // Images someone else is making, or that were started before this page was opened again.
  const waiting = !!data?.items.some((i) => i.greeting?.generating && !making.includes(keyOf(i)));
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, load]);

  const change = useCallback((item: GreetingItem, greeting: Greeting) =>
    setData((d) => d && { ...d, items: d.items.map((i) => (keyOf(i) === keyOf(item) ? { ...i, greeting } : i)) }), []);

  const generate = async (item: GreetingItem, more?: { refreshSiteInfo?: boolean; name?: string }) => {
    setMaking((keys) => [...keys, keyOf(item)]);
    try {
      change(item, await greetingsApi.generate({ clientId: item.clientId, siteId: item.siteId, occasion: data!.occasion, ...more }));
    } catch (e) {
      await load();
      throw e;
    } finally {
      setMaking((keys) => keys.filter((k) => k !== keyOf(item)));
    }
  };

  const items = data?.items ?? [];
  const missing = items.filter((i) => !i.greeting?.imageUrl && !i.greeting?.generating && i.hasLink);
  const ready = items.filter((i) => i.greeting?.imageUrl);
  const toEmail = ready.filter((i) => i.hasLink && !i.greeting!.emailSentAt);
  const toShow = ready.filter((i) => i.hasLink && !i.greeting!.showOnPortal);
  const people = new Set(toEmail.map((i) => i.clientId)).size;

  const generateAll = async () => {
    const queue = [...missing];
    stop.current = false;
    setFailures([]);
    setBulk({ done: 0, total: queue.length });
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let item = queue.shift(); item && !stop.current; item = queue.shift()) {
        const { siteName } = item;
        await generate(item).catch((e) => setFailures((f) => [...f, `${siteName}: ${messageOf(e)}`]));
        setBulk((b) => b && { ...b, done: b.done + 1 });
      }
    }));
    setBulk(null);
  };
  const sendAll = async () => {
    setSending(true);
    setResult(null);
    setError(null);
    try {
      const sent = await greetingsApi.sendAll(data!.occasion, { email: true, portal: true });
      await load();
      setResult(sent);
    } catch (e) {
      await load();
      setError(messageOf(e));
    } finally {
      setSending(false);
    }
  };

  const current = data?.occasions.find((o) => o.id === data.occasion);
  return (
    <>
      <PageHeader title="Greetings" description="Make a personal greeting card for every client website. Then show it at the top of the client's portal, email it, or both." />
      <ClientLinksNav />

      {error && <p role="alert" className={`mb-4 ${alertBox}`}><AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}</p>}

      {!data ? (
        !error && <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="size-4 animate-spin" /> Loading greetings…</p>
      ) : (
        <>
          <section className={`${card} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                {data.occasions.length > 1 ? (
                  <select aria-label="Occasion" value={data.occasion} disabled={!!bulk || sending || making.length > 0} className={`${field} w-auto font-semibold`}
                    onChange={(e) => { occasion.current = e.target.value; setResult(null); setFailures([]); load(); }}>
                    {data.occasions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                ) : (
                  <h2 className="flex items-center gap-2 text-base font-semibold text-slate-950 dark:text-white"><PartyPopper className="size-5 text-brand-700 dark:text-brand-300" /> {current?.label}</h2>
                )}
                <p className={`mt-1 ${quiet}`}>{many(items.length, "website")} · {ready.length} with an image · {items.filter((i) => i.greeting?.visible).length} on the portal · {items.filter((i) => i.greeting?.emailSentAt).length} emailed</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="lg" variant="outline" disabled={!missing.length || !!bulk || sending}
                  onClick={() => setAsk({ icon: Sparkles, title: `Make ${many(missing.length, "image")}?`, text: `Every website without an image gets one, ${AT_ONCE} at a time, about a minute each. AI images are paid per image. Keep this page open until it is done. Nothing is sent or shown yet.`, action: "Generate", run: generateAll })}>
                  {bulk ? <Loader2 className="animate-spin" /> : <Sparkles />} {bulk ? `Making images: ${bulk.done} of ${bulk.total} done` : `Generate all missing${missing.length ? ` (${missing.length})` : ""}`}
                </Button>
                {bulk && <Button type="button" size="lg" variant="outline" onClick={() => { stop.current = true; }}>Stop</Button>}
                <Button type="button" size="lg" disabled={(!toEmail.length && !toShow.length) || !!bulk || sending || !data.canSend}
                  onClick={() => setAsk({
                    icon: Send, title: "Send all greetings?",
                    text: `${toEmail.length ? `${many(people, "client")} will receive ${many(toEmail.length, "email")}${toEmail.length > people ? " (one per website)" : ""}` : "No emails are left to send"}, and ${many(toShow.length, "greeting")} ${toShow.length === 1 ? "is" : "are"} turned on in the portal. Greetings that were already emailed are skipped.${missing.length ? ` ${many(missing.length, "website")} without an image ${missing.length === 1 ? "is" : "are"} left out.` : ""}`,
                    action: "Send all", run: sendAll,
                  })}>
                  {sending ? <Loader2 className="animate-spin" /> : <Send />} {sending ? "Sending…" : "Send all (email + portal)"}
                </Button>
              </div>
            </div>
            {!data.canSend && <p className="mt-3 text-[13px] font-medium text-amber-800 dark:text-amber-200">Emailing is off: the client portal is not online yet, or email is not set up. You can still make images and show them on the portal.</p>}
          </section>

          {failures.length > 0 && (
            <div role="alert" className={`mt-4 ${alertBox}`}>
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0"><p className="font-semibold">{many(failures.length, "image")} could not be made</p><ul className="mt-1 list-disc pl-4">{failures.map((f) => <li key={f} className="break-words">{f}</li>)}</ul></div>
            </div>
          )}
          {result && <Summary result={result} close={() => setResult(null)} />}

          {items.length === 0 ? (
            <p className="mt-6 text-sm text-slate-600 dark:text-slate-400">No client websites yet. Save a client and add their websites under Clients and links first.</p>
          ) : (
            <ul className="mt-6 grid gap-4 lg:grid-cols-2">
              {items.map((item) => (
                <GreetingCard key={`${data.occasion} ${keyOf(item)}`} item={item} canSend={data.canSend} making={making.includes(keyOf(item))} onGenerate={generate} onChange={change} onReload={load} />
              ))}
            </ul>
          )}
        </>
      )}
      <AskDialog ask={ask} close={() => setAsk(null)} act={(run) => { void run(); }} />
    </>
  );
}

export default function GreetingsPage() {
  return (
    <RequireAuth>
      <DashboardLayout>
        <Greetings />
      </DashboardLayout>
    </RequireAuth>
  );
}
