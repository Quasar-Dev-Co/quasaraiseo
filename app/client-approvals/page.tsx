"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { io } from "socket.io-client";
import { AlertCircle, ArrowRight, BadgeCheck, Check, Eye, EyeOff, Info, Loader2, Trash2, X } from "lucide-react";

import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { PageHeader } from "@/components/dashboard/page-header";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle,
} from "@/components/ui/shadcn-alert-dialog";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { AUTO_APPROVED, clientApprovalsApi, type Approvals, type AutoApprove, type Choice, type Fix, type AiFigures, type FixItem, type GeoItem, type Goals, type ReportItem, type SpeedItem, type Text } from "@/lib/client-approvals-api";
import { authToken, realtimeUrl } from "@/lib/client-messages-api";

// What a connected AI app added for clients (technical fixes, monthly reports, AI answer checks, speed tests) waits here until
// someone approves it, or goes to the client at once when an admin turned on Auto approve. Live (Socket.IO /team): new items and choices of colleagues show by themselves.

const card = "rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/50";
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const approvedBy = (by: string) => (by === AUTO_APPROVED ? "Approved automatically" : `Approved by ${by}`);
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

const CATEGORY: Record<Fix["category"], string> = { indexing: "Indexing", content: "Content", links: "Links", geo: "AI answers", speed: "Speed" };
const STATUS: Record<Fix["status"], string> = { open: "Open", progress: "In progress", fixed: "Fixed" };
const PLATFORM: Record<GeoItem["platform"], string> = { chatgpt: "ChatGPT", google_ai: "Google AI", perplexity: "Perplexity", gemini: "Gemini", other: "Other" };
const FIELDS: Array<[keyof Fix, string]> = [["title", "Title"], ["category", "Topic"], ["status", "Status"], ["impact", "Why it matters"], ["was", "Before"], ["now", "After"], ["foundOn", "Found on"], ["fixedOn", "Fixed on"]];

type Ask = { title: string; text: string; choice: Choice };
type Act = (kind: "approve" | "reject" | "hide", choice: Choice) => void;

const Badge = ({ children, good }: { children: ReactNode; good?: boolean }) => (
  <span className={`rounded-md px-1.5 py-0.5 text-xs font-medium ${good ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-300" : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300"}`}>{children}</span>
);

/** Dutch as the client reads it, and the English version when there is one. */
function Both({ value }: { value: Text }) {
  if (!value) return <span className="text-slate-500">Empty</span>;
  return (
    <span className="whitespace-pre-line break-words">
      {value.nl}
      {value.en && <span className="mt-0.5 block text-slate-500 dark:text-slate-400"><span className="text-xs font-semibold">EN</span> {value.en}</span>}
    </span>
  );
}

function fieldValue(key: keyof Fix, fix: Partial<Fix>): ReactNode {
  if (key === "category") return fix.category ? CATEGORY[fix.category] : "Empty";
  if (key === "status") return fix.status ? STATUS[fix.status] : "Empty";
  if (key === "foundOn" || key === "fixedOn") return fix[key] ? date(fix[key]) : "Empty";
  return <Both value={fix[key] ?? null} />;
}

function FixRow({ item, buttons }: { item: FixItem; buttons: ReactNode }) {
  const { fix, pending } = item;
  const changed = pending ? FIELDS.filter(([key]) => key in pending) : [];
  return (
    <li className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1 text-sm text-slate-800 dark:text-slate-200">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-950 dark:text-white">{fix.title?.nl}</span>
          <Badge>{pending ? "Change" : "Technical fix"}</Badge>
          {!pending && <><Badge>{CATEGORY[fix.category]}</Badge><Badge good={fix.status === "fixed"}>{STATUS[fix.status]}</Badge></>}
        </p>
        {pending ? (
          <dl className="mt-2 space-y-2">
            {changed.map(([key, label]) => (
              <div key={key}>
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
                <dd className="mt-0.5 grid items-start gap-2 sm:grid-cols-[1fr_auto_1fr]">
                  <span className="text-slate-500 dark:text-slate-400">{fieldValue(key, fix)}</span>
                  <ArrowRight className="mt-0.5 size-4 rotate-90 text-slate-400 sm:rotate-0" aria-label="becomes" />
                  <span>{fieldValue(key, pending)}</span>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <>
            {fix.title?.en && <p className="mt-0.5 text-slate-500 dark:text-slate-400"><span className="text-xs font-semibold">EN</span> {fix.title.en}</p>}
            <dl className="mt-2 space-y-2">
              {([["impact", "Why it matters"], ["was", "Before"], ["now", "After"]] as const).map(([key, label]) => fix[key] && (
                <div key={key}><dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt><dd className="mt-0.5"><Both value={fix[key]} /></dd></div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Found {date(fix.foundOn)}{fix.fixedOn && ` · Fixed ${date(fix.fixedOn)}`}{item.approvedBy && ` · ${approvedBy(item.approvedBy)}`}</p>
          </>
        )}
      </div>
      {buttons}
    </li>
  );
}

function GeoRow({ item, buttons }: { item: GeoItem; buttons: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1 text-sm text-slate-800 dark:text-slate-200">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-950 dark:text-white">“{item.query}”</span>
          <Badge>{PLATFORM[item.platform]}</Badge>
          <Badge good={item.mentioned}>{item.mentioned ? `Mentioned${item.position ? `, place ${item.position}` : ""}` : "Not mentioned"}</Badge>
        </p>
        {item.answerExcerpt && <p className="mt-2 max-w-3xl whitespace-pre-line break-words rounded-lg bg-slate-50 px-3 py-2 dark:bg-white/5">{item.answerExcerpt}</p>}
        <p className="mt-1.5 flex flex-wrap gap-x-2 text-xs text-slate-500 dark:text-slate-400">
          <span>Checked {date(item.checkedAt)}{item.approvedBy && ` · ${approvedBy(item.approvedBy)}`}</span>
          {item.citedUrl && /^https?:\/\//i.test(item.citedUrl) && <a href={item.citedUrl} target="_blank" rel="noreferrer noopener" className="break-all hover:underline">{item.citedUrl}</a>}
        </p>
      </div>
      {buttons}
    </li>
  );
}

function SpeedRow({ item, buttons }: { item: SpeedItem; buttons: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1 text-sm text-slate-800 dark:text-slate-200">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-950 dark:text-white">Website speed: {item.score} of 100</span>
          <Badge>Google PageSpeed, mobile</Badge>
        </p>
        <p className="mt-2">Loading time {(item.lcpMs / 1000).toFixed(1)} s · Blocked for {item.tbtMs} ms · Layout shift {item.cls.toFixed(2)}</p>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">Tested {date(item.checkedAt)}{item.approvedBy && ` · ${approvedBy(item.approvedBy)}`}</p>
      </div>
      {buttons}
    </li>
  );
}

const num = (n: number | null | undefined) => (n == null ? "not measured" : n.toLocaleString());
const CHANNELS = [["aio", "Google AI"], ["gpt", "ChatGPT"], ["google", "Google"]] as const;
const CHECK = { yes: "Named", no: "Not named", source: "Source of the answer", top: "At the top" };

/** Every figure of a report, because all of it becomes visible to the client. */
function Figures({ ai }: { ai: AiFigures | null }) {
  if (!ai) return <span className="text-slate-500">Empty</span>;
  const head = "text-xs font-medium text-slate-500 dark:text-slate-400", box = "mt-1 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-white/5 dark:border-white/10";
  return (
    <div className="space-y-3">
      <ul className="space-y-0.5">
        <li>Seen in AI answers: <b className="tabular-nums">{num(ai.now)}</b> (period before: {num(ai.prev)})</li>
        {ai.chatgpt && <li>Visitors via ChatGPT: <b className="tabular-nums">{num(ai.chatgpt[0])}</b> (period before: {num(ai.chatgpt[1])})</li>}
      </ul>
      {!!ai.weekly?.length && (
        <div>
          <p className={head}>Seen in AI answers per week</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {ai.weekly.map((w) => <li key={w.start} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs tabular-nums dark:bg-white/10">{date(w.start)}: <b>{w.value === null ? "–" : num(w.value)}</b></li>)}
          </ul>
        </div>
      )}
      {!!ai.pages?.length && (
        <div>
          <p className={head}>Pages AI shows most (before → now)</p>
          <ul className={box}>
            {ai.pages.map((p) => (
              <li key={p.title} className="flex items-baseline justify-between gap-3 px-3 py-1.5">
                <span className="min-w-0 break-words">{p.url && /^https?:\/\//i.test(p.url) ? <a href={p.url} target="_blank" rel="noreferrer noopener" className="hover:underline">{p.title}</a> : p.title}</span>
                <span className="shrink-0 tabular-nums">{p.prev == null ? "–" : num(p.prev)} → <b>{num(p.now)}</b></span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!!ai.checks?.length && (
        <div>
          <p className={head}>Checked questions</p>
          <ul className={box}>
            {ai.checks.map((c) => (
              <li key={c.question} className="px-3 py-2">
                <p className="break-words font-medium">“{c.question}”</p>
                <div className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-2">
                  {CHANNELS.map(([key, label]) => (
                    <div key={key} className="min-w-0"><span className={head}>{label}: {c[key] ? CHECK[c[key][0]] : "not checked"}</span>{c[key] && <div><Both value={c[key][1]} /></div>}</div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const GOALS: Array<[keyof Goals, string]> = [["ai", "AI answers per month"], ["impr", "Seen in Google per month"], ["clicks", "Visitors from Google per month"]];

function ReportRow({ item, buttons }: { item: ReportItem; buttons: ReactNode }) {
  const { report, pending } = item, goals = pending?.goals ?? report.goals;
  const label = "text-xs font-medium text-slate-500 dark:text-slate-400";
  const parts = ([["title", "Title"], ["note", "Note"], ["ai", "AI answer figures"]] as const).filter(([key]) => (pending ? key in pending : key !== "title" && report[key]));
  const show = (key: "title" | "note" | "ai", from: Partial<typeof report>) => (key === "ai" ? <Figures ai={from.ai ?? null} /> : <Both value={from[key] ?? null} />);
  return (
    <li className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1 text-sm text-slate-800 dark:text-slate-200">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-950 dark:text-white">Monthly report of {date(report.reportDate)}</span>
          <Badge>{pending ? "Change" : "AI answers"}</Badge>
        </p>
        {!pending && <p className="mt-0.5"><Both value={report.title} /></p>}
        <dl className="mt-2 space-y-3">
          {parts.map(([key, name]) => (
            <div key={key}>
              <dt className={label}>{name}</dt>
              <dd className="mt-0.5">
                {pending ? (
                  <div className="grid items-start gap-4 xl:grid-cols-2">
                    <div className="text-slate-500 dark:text-slate-400"><p className={label}>The client sees now</p>{show(key, report)}</div>
                    <div><p className={label}>Becomes</p>{show(key, pending)}</div>
                  </div>
                ) : show(key, report)}
              </dd>
            </div>
          ))}
          {goals && (
            <div>
              <dt className={label}>New goals for this client</dt>
              {GOALS.map(([key, name]) => goals[key] !== undefined && (
                <dd key={key} className="mt-0.5">{name}: <span className="text-slate-500 dark:text-slate-400">{item.goalsNow?.[key]?.toLocaleString() ?? "no goal"}</span> → <b className="tabular-nums">{goals[key].toLocaleString()}</b></dd>
              ))}
            </div>
          )}
        </dl>
        {item.approvedBy && !pending && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{approvedBy(item.approvedBy)}</p>}
      </div>
      {buttons}
    </li>
  );
}

const only = (part: Partial<Choice>): Choice => ({ fixes: [], reports: [], geo: [], speed: [], ...part });
const size = (c: Choice) => c.fixes.length + c.reports.length + c.geo.length + c.speed.length;

function SiteGroup({ group, waiting, busy, act, ask }: { group: { id: string; name: string; url: string } & Choice; waiting: boolean; busy: boolean; act: Act; ask: (a: Ask) => void }) {
  const total = size(group);
  const reject = (choice: Choice, name: string) => {
    const change = size(choice) === 1 && Boolean((choice.fixes[0] ?? choice.reports[0])?.pending);
    ask({
      title: change ? "Reject this change?" : `Reject ${name}?`,
      text: change ? "The change is dropped. The client keeps seeing the current version." : "New items are deleted, and proposed changes are dropped. The client never sees them. This cannot be undone here.",
      choice,
    });
  };
  const buttons = (choice: Choice, name: string) => (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      {waiting ? (
        <>
          <Button type="button" size="lg" disabled={busy} onClick={() => act("approve", choice)} aria-label={`Approve ${name}`}><Check /> Approve</Button>
          <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => reject(choice, "this item")} aria-label={`Reject ${name}`}><X /> Reject</Button>
        </>
      ) : (
        <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => act("hide", choice)} aria-label={`Hide ${name} from the client`}><EyeOff /> Hide from client</Button>
      )}
    </div>
  );
  return (
    <section className={card} aria-label={group.name}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/10">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-950 dark:text-white">{group.name}</h2>
          <p className="text-[13px] text-slate-600 dark:text-slate-400">
            {[group.fixes.length && many(group.fixes.length, "technical fix", "technical fixes"), group.reports.length && many(group.reports.length, "monthly report"), group.geo.length && many(group.geo.length, "AI answer check"), group.speed.length && many(group.speed.length, "speed test")].filter(Boolean).join(" · ")}
          </p>
        </div>
        {waiting && total > 1 && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => act("approve", group)}><Check /> Approve all {total}</Button>
            <Button type="button" size="lg" variant="ghost" disabled={busy} onClick={() => reject(group, `all ${total} items of ${group.name}`)}><X /> Reject all</Button>
          </div>
        )}
      </header>
      <ul className="divide-y divide-slate-100 dark:divide-white/5">
        {group.fixes.map((f) => <FixRow key={f.id} item={f} buttons={buttons(only({ fixes: [f] }), f.fix.title?.nl ?? "this fix")} />)}
        {group.reports.map((r) => <ReportRow key={r.id} item={r} buttons={buttons(only({ reports: [r] }), `the report of ${date(r.report.reportDate)}`)} />)}
        {group.geo.map((g) => <GeoRow key={g.id} item={g} buttons={buttons(only({ geo: [g] }), `the check “${g.query}”`)} />)}
        {group.speed.map((s) => <SpeedRow key={s.id} item={s} buttons={buttons(only({ speed: [s] }), "the speed test")} />)}
      </ul>
    </section>
  );
}

/** The switch. Turning on asks first, because clients then see AI work that nobody checked. */
function AutoApproveBar({ auto, waiting, busy, change }: { auto: AutoApprove; waiting: number; busy: boolean; change: (on: boolean, withWaiting: boolean) => void }) {
  const { user } = useAuth();
  const [asking, setAsking] = useState(false);
  const [withWaiting, setWithWaiting] = useState(true);
  const admin = user?.role === "super";
  return (
    <section className={`${card} mb-4 flex items-start gap-4 px-5 py-4`} aria-label="Auto approve">
      <Switch className="mt-0.5" checked={auto.on} disabled={!admin || busy} aria-labelledby="auto-approve-name" aria-describedby="auto-approve-text"
        onCheckedChange={(on) => { if (on) { setWithWaiting(true); setAsking(true); } else change(false, false); }} />
      <div className="min-w-0 text-sm">
        <p id="auto-approve-name" className="font-semibold text-slate-950 dark:text-white">Auto approve</p>
        <p id="auto-approve-text" className="mt-0.5 text-slate-600 dark:text-slate-400">
          {auto.on
            ? <>On{auto.by && auto.at && <> since {date(auto.at)}, by <span className="break-words">{auto.by}</span></>}. Clients see what a connected AI app adds at once, without a check.{waiting > 0 && " What was already waiting, or was hidden by someone, stays below until you decide."}</>
            : "Off. Clients see what a connected AI app adds after someone approves it here."}
          {!admin && " Only an admin can change this."}
        </p>
      </div>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia><Eye /></AlertDialogMedia>
            <AlertDialogTitle>Turn on Auto approve?</AlertDialogTitle>
            <AlertDialogDescription>Clients will see everything a connected AI app adds or changes at once, also when a number or text is wrong. You can hide an item or turn this off at any time.</AlertDialogDescription>
          </AlertDialogHeader>
          {waiting > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-800 dark:border-white/10 dark:text-slate-200">
              <input type="checkbox" checked={withWaiting} onChange={(e) => setWithWaiting(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-brand-700" />
              Also approve {waiting === 1 ? "the item" : `all ${waiting} items`} waiting now
            </label>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setAsking(false); change(true, withWaiting && waiting > 0); }}>Turn on</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function ClientApprovals() {
  const [data, setData] = useState<Approvals | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<"waiting" | "approved">("waiting");
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [asking, setAsking] = useState<Ask | null>(null);

  // Several changes can come in quickly: only the newest answer may change the list.
  const asked = useRef(0);
  const load = useCallback(async () => {
    const turn = ++asked.current;
    try {
      const next = await clientApprovalsApi.list();
      if (turn === asked.current) { setData(next); setError(null); }
    } catch (e) {
      if (turn === asked.current) setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVisible);
    const token = authToken();
    const socket = token ? io(`${realtimeUrl()}/team`, { auth: { token }, transports: ["websocket", "polling"] }) : null;
    socket?.on("connect", () => { setLive(true); load(); });
    socket?.on("disconnect", () => setLive(false));
    socket?.on("approval", load);
    return () => { document.removeEventListener("visibilitychange", onVisible); socket?.close(); };
  }, [load]);

  const act: Act = async (kind, choice) => {
    setBusy(true);
    setNotice(null);
    let failed: string | null = null;
    try {
      const { skipped } = await clientApprovalsApi[kind](choice);
      if (skipped) setNotice(`${many(skipped, "item was", "items were")} changed or handled by someone else meanwhile. Check the list again.`);
    } catch (e) {
      failed = messageOf(e);
    }
    await load();
    if (failed) setError(failed);
    setBusy(false);
  };

  const switchAuto = async (on: boolean, withWaiting: boolean) => {
    setBusy(true);
    setNotice(null);
    try {
      await clientApprovalsApi.setAuto(on);
    } catch (e) {
      await load();
      setError(messageOf(e));
      setBusy(false);
      return;
    }
    if (withWaiting && data) return act("approve", only(data));
    await load();
    setBusy(false);
  };

  const shown = tab === "waiting" ? data : data?.approved;
  const groups = useMemo(() => {
    const bySite = new Map<string, { id: string; name: string; url: string } & Choice>();
    const of = (i: FixItem | ReportItem | GeoItem | SpeedItem) => {
      if (!bySite.has(i.siteId)) bySite.set(i.siteId, { id: i.siteId, name: i.siteName, url: i.siteUrl, ...only({}) });
      return bySite.get(i.siteId)!;
    };
    shown?.fixes.forEach((f) => of(f).fixes.push(f));
    shown?.reports.forEach((r) => of(r).reports.push(r));
    shown?.geo.forEach((g) => of(g).geo.push(g));
    shown?.speed.forEach((s) => of(s).speed.push(s));
    return [...bySite.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [shown]);

  return (
    <>
      <PageHeader />

      {error && (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-400/20 dark:bg-red-400/10 dark:text-red-200">
          <AlertCircle className="size-4 shrink-0" /> {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200">
          <Info className="size-4 shrink-0" /> {notice}
        </p>
      )}

      {data?.autoApprove && <AutoApproveBar auto={data.autoApprove} waiting={size(data)} busy={busy} change={switchAuto} />}

      <div className="mb-4 flex flex-wrap items-center gap-4">
        <div role="tablist" aria-label="Show" className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-slate-900/50">
          {([["waiting", "Waiting", data?.waiting], ["approved", "Visible to clients", undefined]] as const).map(([id, label, count]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${tab === id ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"}`}>
              {label} {count !== undefined && <span className="tabular-nums opacity-70">{count}</span>}
            </button>
          ))}
        </div>
        <span className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400">
          <span className={`size-2 rounded-full ${live ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`} /> {live ? "Live" : "Connecting…"}
        </span>
      </div>

      {!data ? (
        !error && <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><Loader2 className="size-4 animate-spin" /> Loading…</p>
      ) : groups.length === 0 ? (
        <div className={`${card} px-5 py-10 text-center`}>
          <BadgeCheck className="mx-auto size-7 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-900 dark:text-white">{tab === "waiting" ? "Nothing waits for approval" : "Nothing from an AI app is visible yet"}</p>
          <p className="mx-auto mt-1 max-w-lg text-sm text-slate-600 dark:text-slate-400">When a connected AI app adds a technical fix, a monthly report, an AI answer check or a speed test for a client, it {data.autoApprove?.on ? "goes straight to Visible to clients." : "shows up here first."}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => <SiteGroup key={g.id} group={g} waiting={tab === "waiting"} busy={busy} act={act} ask={setAsking} />)}
        </div>
      )}

      <AlertDialog open={asking !== null} onOpenChange={(open) => { if (!open) setAsking(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive"><Trash2 /></AlertDialogMedia>
            <AlertDialogTitle>{asking?.title}</AlertDialogTitle>
            <AlertDialogDescription>{asking?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { const choice = asking?.choice; setAsking(null); if (choice) act("reject", choice); }}>Reject</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default function ClientApprovalsPage() {
  return (
    <RequireAuth>
      <DashboardLayout>
        <ClientApprovals />
      </DashboardLayout>
    </RequireAuth>
  );
}
