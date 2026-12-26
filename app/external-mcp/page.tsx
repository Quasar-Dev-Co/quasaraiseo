"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  AlertCircle, AlertTriangle, Bot, Check, ChevronDown, ChevronRight, Copy, Database, ExternalLink, FileText, KeyRound, Loader2,
  MousePointerClick, Plug, RefreshCw, Search, Server, ShieldAlert, Terminal, Trash2, Undo2, Unplug, Zap, type LucideIcon,
} from "lucide-react";

import { Antigravity, Claude, ClaudeCode, Cursor, MCP, OpenAI } from "@lobehub/icons";
import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { PageHeader } from "@/components/dashboard/page-header";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle,
} from "@/components/ui/shadcn-alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import {
  ACCESS_LABEL, ACCESS_TEXT, ExternalMcpError, externalMcpApi,
  type ExternalMcpOverview, type McpAccessLevel, type McpActivity,
} from "@/lib/external-mcp-api";

// Admin only. Connect an outside AI app (Claude, ChatGPT, Meta Muse, Antigravity,
// Cursor, VS Code or any MCP app) to Quasar; with Full system access it can read and
// change the database, the stored files and the server. Every call it makes is in
// the Tracker, with what changed and an Undo for database rows and files.

const card = "rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/50";
const field =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-400/20 dark:border-white/10 dark:bg-slate-800 dark:text-white";
/** A select that is as wide as its text. */
const pick = field.replace("w-full ", "w-auto ");
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

function ago(iso: string | null): string {
  if (!iso) return "Never";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 14) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (text: string, id = text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      window.prompt("Copy this:", text);
    }
  };
  return { copied, copy };
}

function CopyField({ value, id, label }: { value: string; id?: string; label?: string }) {
  const { copied, copy } = useCopy();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[12.5px] text-slate-800 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200" title={value}>
        {value}
      </code>
      <Button type="button" variant="outline" size="lg" onClick={() => copy(value, id)}>
        {copied === (id ?? value) ? <Check /> : <Copy />} {copied === (id ?? value) ? "Copied" : label ?? "Copy"}
      </Button>
    </div>
  );
}

function AccessBadge({ access }: { access: McpAccessLevel | string | undefined }) {
  const a = (access === "full" || access === "manage" ? access : "read") as McpAccessLevel;
  const tone =
    a === "full" ? "bg-red-50 text-red-700 dark:bg-red-400/10 dark:text-red-300"
      : a === "manage" ? "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200"
        : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300";
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${tone}`}>{ACCESS_LABEL[a]}</span>;
}

// ─── Connect ───

type AppGuide = {
  id: string;
  name: string;
  note: string;
  logo: ReactNode;
  oneClick?: { label: string; href: (url: string) => string };
  open?: { label: string; href: string };
  steps: (url: string) => ReactNode[];
  copy?: (url: string) => { label: string; value: string }[];
};

// VS Code's logo (not in @lobehub/icons), drawn like the other brand tiles.
function VsCodeLogo() {
  return (
    <span className="flex size-10 items-center justify-center bg-[#007ACC]">
      <svg viewBox="0 0 24 24" className="size-6" fill="#fff" aria-hidden="true">
        <path d="M23.15 2.587 18.21.21a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.377A1.5 1.5 0 0 0 24 20.06V3.939a1.5 1.5 0 0 0-.85-1.352zm-5.146 14.861L10.826 12l7.178-5.448v10.896z" />
      </svg>
    </span>
  );
}

const APPS: AppGuide[] = [
  {
    id: "claude", name: "Claude", logo: <Claude.Avatar size={40} shape="square" />, note: "claude.ai, Claude Desktop and the Claude phone app",
    open: { label: "Open Claude connectors", href: "https://claude.ai/settings/connectors" },
    steps: () => [
      <>Click <b>Open Claude connectors</b> (Settings → Connectors).</>,
      <>Click <b>Add custom connector</b>. Name: <b>Quasar</b>. URL: the server address above.</>,
      <>Click <b>Add</b>, then <b>Connect</b>. Quasar opens: choose the access and click <b>Allow</b>.</>,
      <>It now works in every chat, and in Claude Desktop and on the phone with the same account.</>,
    ],
  },
  {
    id: "chatgpt", name: "ChatGPT", logo: <OpenAI.Avatar size={40} shape="square" />, note: "chatgpt.com (Plus, Pro, Business, Enterprise, Edu)",
    open: { label: "Open ChatGPT apps", href: "https://chatgpt.com/plugins" },
    steps: () => [
      <>Click <b>Open ChatGPT apps</b>, then <b>+</b> → <b>Create MCP App</b>. (Older accounts: Settings → Apps → Advanced settings → turn on <b>Developer mode</b> → <b>Create app</b>.)</>,
      <>Name: <b>Quasar</b>. MCP server URL: the server address above. Authentication: <b>OAuth</b>.</>,
      <>Click <b>Create</b>. Quasar opens: choose the access and click <b>Allow</b>.</>,
      <>In a chat, pick Quasar from the + menu (Developer mode) to use it. Business plans may need a workspace admin to allow custom apps.</>,
    ],
  },
  {
    id: "muse", name: "Muse", logo: <Image src="/muse/muse.jpeg" alt="" width={40} height={40} className="size-10 object-cover" />, note: "meta.ai and Meta Muse",
    open: { label: "Open Meta AI", href: "https://www.meta.ai/" },
    steps: () => [
      <>Click <b>Copy the message for Muse</b> and paste it into a new Meta AI chat.</>,
      <>Muse builds the connector. When it opens Quasar, choose the access and click <b>Allow</b>.</>,
      <>If Muse asks for a key instead, create one under <b>Connections → Access key for other apps</b> and give it that.</>,
    ],
    copy: (url) => [{
      label: "Copy the message for Muse",
      value: `Add a custom connector to my remote MCP server.\nName: Quasar\nURL: ${url}\nTransport: Streamable HTTP. Authentication: OAuth (the server publishes /.well-known/oauth-protected-resource and supports dynamic client registration). Save it so I can use it in later chats, then list its tools.`,
    }],
  },
  {
    id: "antigravity", name: "Antigravity", logo: <Antigravity.Avatar size={40} shape="square" />, note: "Google Antigravity (IDE and agy CLI)",
    steps: () => [
      <>In Antigravity open the agent panel <b>…</b> → <b>MCP Servers</b> → <b>Manage MCP Servers</b> → <b>View raw config</b>.</>,
      <>Add the <b>quasar-seo</b> entry below inside <code>mcpServers</code> and save (file: <code>~/.gemini/config/mcp_config.json</code>).</>,
      <>Antigravity opens Quasar to sign in: choose the access and click <b>Allow</b>. Or use the command line version.</>,
    ],
    copy: (url) => [
      { label: "Copy config", value: JSON.stringify({ mcpServers: { "quasar-seo": { serverUrl: url, timeoutSeconds: 300 } } }, null, 2) },
      { label: "Copy CLI command", value: `agy mcp add --type http quasar-seo ${url}` },
    ],
  },
  {
    id: "cursor", name: "Cursor", logo: <Cursor.Avatar size={40} shape="square" />, note: "One click: installs, then signs in",
    oneClick: { label: "Add to Cursor", href: (url) => `cursor://anysphere.cursor-deeplink/mcp/install?name=quasar-seo&config=${btoa(JSON.stringify({ url }))}` },
    steps: () => [<>Click <b>Add to Cursor</b> and confirm in Cursor.</>, <>Click <b>Connect</b> next to quasar-seo in Cursor’s MCP settings, then <b>Allow</b> in Quasar.</>],
  },
  {
    id: "vscode", name: "VS Code", logo: <VsCodeLogo />, note: "One click: GitHub Copilot agent mode",
    oneClick: { label: "Add to VS Code", href: (url) => `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "quasar-seo", type: "http", url }))}` },
    steps: () => [<>Click <b>Add to VS Code</b> and click <b>Install</b> in VS Code.</>, <>Start the server; VS Code opens Quasar to sign in. Click <b>Allow</b>.</>],
  },
  {
    id: "claude-code", name: "Claude Code", logo: <ClaudeCode.Avatar size={40} shape="square" />, note: "Terminal",
    steps: () => [<>Run the command below in a terminal.</>, <>In Claude Code type <b>/mcp</b>, choose quasar-seo → <b>Authenticate</b>, then <b>Allow</b> in Quasar.</>],
    copy: (url) => [{ label: "Copy command", value: `claude mcp add --transport http quasar-seo ${url}` }],
  },
  {
    id: "other", name: "Any other MCP app", logo: <MCP.Avatar size={40} shape="square" />, note: "Windsurf, Zed, n8n, LM Studio, your own agent…",
    steps: () => [
      <>Add a remote MCP server (Streamable HTTP) with the server address above. Apps that support sign-in (OAuth) open Quasar: click <b>Allow</b>.</>,
      <>Apps without sign-in: create a key under <b>Connections → Access key for other apps</b> and send it as <code>Authorization: Bearer …</code>, or add <code>?key=…</code> to the address.</>,
    ],
  },
];

function AppCard({ app, url }: { app: AppGuide; url: string }) {
  const [open, setOpen] = useState(false);
  const { copied, copy } = useCopy();
  return (
    <div className={`${card} flex flex-col p-4`}>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg ring-1 ring-slate-200 dark:ring-white/10">{app.logo}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-950 dark:text-white">{app.name}</p>
          <p className="text-[13px] text-slate-500 dark:text-slate-400">{app.note}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {app.oneClick && (
          <Button render={<a href={app.oneClick.href(url)} />} nativeButton={false} size="lg">
            <MousePointerClick /> {app.oneClick.label}
          </Button>
        )}
        {app.open && (
          <Button render={<a href={app.open.href} target="_blank" rel="noreferrer" />} nativeButton={false} size="lg" variant={app.oneClick ? "outline" : "default"} onClick={() => setOpen(true)}>
            <ExternalLink /> {app.open.label}
          </Button>
        )}
        {app.copy?.(url).map((c) => (
          <Button key={c.label} type="button" size="lg" variant={app.open || app.oneClick ? "outline" : "default"} onClick={() => { copy(c.value, c.label); setOpen(true); }}>
            {copied === c.label ? <Check /> : <Copy />} {copied === c.label ? "Copied" : c.label}
          </Button>
        ))}
        <Button type="button" size="lg" variant="ghost" onClick={() => setOpen((v) => !v)}>
          {open ? <ChevronDown /> : <ChevronRight />} Steps
        </Button>
      </div>
      {open && (
        <ol className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-[13.5px] leading-relaxed text-slate-700 dark:border-white/10 dark:text-slate-300">
          {app.steps(url).map((s, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-semibold text-brand-700 dark:bg-brand-400/10 dark:text-brand-300">{i + 1}</span>
              <span className="[&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[12px] dark:[&_code]:bg-white/10">{s}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function ConnectTab({ url }: { url: string }) {
  return (
    <div className="space-y-6">
      <div className={`${card} p-5`}>
        <p className="font-semibold text-slate-950 dark:text-white">Server address</p>
        <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-400">
          Every app connects to this address. No key to copy: the app opens Quasar, you choose what it may do and click Allow.
        </p>
        <div className="mt-3"><CopyField value={url} label="Copy address" /></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {(["read", "manage", "full"] as McpAccessLevel[]).map((a) => (
            <div key={a} className="rounded-lg border border-slate-200 p-3 dark:border-white/10">
              <AccessBadge access={a} />
              <p className="mt-1.5 text-[12.5px] leading-snug text-slate-600 dark:text-slate-400">{ACCESS_TEXT[a]}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {APPS.map((app) => <AppCard key={app.id} app={app} url={url} />)}
      </div>
    </div>
  );
}

// ─── Tracker ───

function ToolIcon({ tool }: { tool: string }) {
  if (tool.startsWith("db_")) return <Database className="size-4" />;
  if (tool.startsWith("storage_")) return <FileText className="size-4" />;
  if (tool.startsWith("server_")) return <Terminal className="size-4" />;
  if (tool === "undo") return <Undo2 className="size-4" />;
  if (tool.startsWith("wp_") || tool.startsWith("seo_")) return <Zap className="size-4" />;
  return <Bot className="size-4" />;
}
const TOOL_NAMES: Record<string, string> = {
  undo: "Undo",
  db_list_tables: "Looked at the tables", db_describe_table: "Looked at a table", db_query: "Read the database",
  db_insert: "Added database rows", db_update: "Changed database rows", db_delete: "Deleted database rows", db_execute_sql: "Ran SQL",
  storage_list: "Listed files", storage_read: "Read a file", storage_write: "Saved a file", storage_delete: "Deleted a file",
  server_status: "Checked the server", server_logs: "Read the server logs", server_run_command: "Ran a server command",
};
const prettyTool = (t: string) => TOOL_NAMES[t] ?? t.replace(/^wp_/, "WordPress: ").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const show = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "string" ? v : JSON.stringify(v));

function Json({ value }: { value: unknown }) {
  return (
    <pre className="max-h-72 overflow-auto rounded-lg bg-slate-50 p-3 font-mono text-[12px] leading-relaxed text-slate-800 dark:bg-slate-800 dark:text-slate-200">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

/** Rows before and after: only the fields that changed, old → new. Otherwise both sides as they are. */
function Changes({ before, after }: { before: unknown; after: unknown }) {
  const rows = (v: unknown) => (Array.isArray(v) && v.every((r) => r && typeof r === "object" && !Array.isArray(r)) ? (v as Record<string, unknown>[]) : null);
  const b = rows(before), a = rows(after);
  if (b && a && b.length && a.length) {
    const keyOf = (r: Record<string, unknown>) => String(r.id ?? JSON.stringify(r));
    return (
      <div className="space-y-2">
        {a.slice(0, 50).map((row) => {
          const old = b.find((r) => keyOf(r) === keyOf(row)) ?? {};
          const diff = Object.keys({ ...old, ...row }).filter((k) => JSON.stringify(old[k]) !== JSON.stringify(row[k]));
          return (
            <div key={keyOf(row)} className="rounded-lg border border-slate-200 p-3 text-[12.5px] dark:border-white/10">
              <p className="mb-1.5 font-mono text-slate-500">{row.id !== undefined ? `id ${show(row.id)}` : "row"}</p>
              {diff.length === 0 ? <p className="text-slate-500">No field changed.</p> : diff.map((k) => (
                <p key={k} className="grid grid-cols-[minmax(90px,auto)_1fr] gap-2 font-mono">
                  <span className="text-slate-500">{k}</span>
                  <span className="break-all"><span className="text-red-700 line-through dark:text-red-300">{show(old[k])}</span> → <span className="text-emerald-700 dark:text-emerald-300">{show(row[k])}</span></span>
                </p>
              ))}
            </div>
          );
        })}
        {a.length > 50 && <p className="text-[12.5px] text-slate-500">And {a.length - 50} more rows.</p>}
      </div>
    );
  }
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div><p className="mb-1 text-[12px] font-semibold text-slate-500">Before</p>{before === null || before === undefined || (Array.isArray(before) && !before.length) ? <p className="text-[13px] text-slate-500">Nothing (new)</p> : <Json value={before} />}</div>
      <div><p className="mb-1 text-[12px] font-semibold text-slate-500">After</p>{after === null || after === undefined || (Array.isArray(after) && !after.length) ? <p className="text-[13px] text-slate-500">Nothing (removed)</p> : <Json value={after} />}</div>
    </div>
  );
}

type Confirm = { title: string; text: string; action: string; danger?: boolean; run: () => Promise<unknown> };

function ConfirmDialog({ ask, onClose }: { ask: Confirm | null; onClose: () => void }) {
  return (
    <AlertDialog open={ask !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className={ask?.danger ? "bg-destructive/10 text-destructive" : "bg-brand-50 text-brand-700 dark:bg-brand-400/10 dark:text-brand-300"}>
            {ask?.danger ? <AlertTriangle /> : <Undo2 />}
          </AlertDialogMedia>
          <AlertDialogTitle>{ask?.title}</AlertDialogTitle>
          <AlertDialogDescription>{ask?.text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant={ask?.danger ? "destructive" : "default"} onClick={() => { const run = ask?.run; onClose(); void run?.(); }}>
            {ask?.action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ActivityItem({ item, onUndone, onError }: { item: McpActivity; onUndone: (text: string) => void; onError: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Confirm | null>(null);
  const undo = (force: boolean) => async () => {
    setBusy(true);
    try {
      const r = await externalMcpApi.undo(item.id, force);
      onUndone(r.summary);
    } catch (e) {
      if (e instanceof ExternalMcpError && e.conflict) {
        setAsk({ title: "This changed again since", text: `${e.message} The newer values will be lost.`, action: "Undo anyway", danger: true, run: undo(true) });
      } else onError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="border-b border-slate-100 last:border-0 dark:border-white/5">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/5">
        <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ${item.status === "error" ? "bg-red-50 text-red-600 dark:bg-red-400/10 dark:text-red-300" : item.changed ? "bg-brand-50 text-brand-700 dark:bg-brand-400/10 dark:text-brand-300" : "bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400"}`}>
          <ToolIcon tool={item.tool} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-slate-950 dark:text-white">{prettyTool(item.tool)}</span>
            {item.status === "error" && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-400/10 dark:text-red-300">Failed</span>}
            {item.undoneAt && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">Undone</span>}
            {!item.changed && item.status === "ok" && <span className="text-[12px] text-slate-400">read</span>}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-slate-600 dark:text-slate-400">{item.summary || item.error || item.target || "—"}</span>
        </span>
        <span className="shrink-0 text-right text-[12px] text-slate-500">
          <span className="block font-medium text-slate-700 dark:text-slate-300">{item.connectionName}</span>
          <span title={when(item.createdAt)}>{ago(item.createdAt)}</span>
        </span>
      </button>
      {open && (
        <div className="space-y-4 bg-slate-50/60 px-4 py-4 dark:bg-white/[0.02] sm:pl-15">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12.5px] text-slate-600 dark:text-slate-400">
            <span>{when(item.createdAt)}</span>
            <span>App: <b className="font-medium text-slate-800 dark:text-slate-200">{item.connectionName}</b></span>
            <span>Admin: {item.userEmail}</span>
            <span>{item.ms} ms</span>
            {item.undoneAt && <span>Undone {ago(item.undoneAt)} by {item.undoneBy}</span>}
          </div>
          {item.error && <p className="rounded-lg bg-red-50 p-3 text-[13px] text-red-800 dark:bg-red-400/10 dark:text-red-200">{item.error}</p>}
          {(item.before !== null || item.after !== null) && <div><p className="mb-1.5 text-[13px] font-semibold text-slate-800 dark:text-slate-200">What changed</p><Changes before={item.before} after={item.after} /></div>}
          {item.changed && item.before === null && item.after === null && item.tool.startsWith("wp_") && (
            <p className="text-[13px] text-slate-600 dark:text-slate-400">WordPress changes can be undone in MCP Chat → History.</p>
          )}
          <div><p className="mb-1.5 text-[13px] font-semibold text-slate-800 dark:text-slate-200">What the app sent</p><Json value={item.args} /></div>
          {item.canUndo && (
            <Button type="button" variant="outline" size="lg" disabled={busy} onClick={() => setAsk({ title: "Undo this change?", text: `${item.summary ?? "This change"} will be taken back. The undo is recorded in the tracker too.`, action: "Undo", run: undo(false) })}>
              {busy ? <Loader2 className="animate-spin" /> : <Undo2 />} Undo
            </Button>
          )}
          {item.changed && !item.canUndo && !item.undoneAt && item.status === "ok" && !item.tool.startsWith("wp_") && (
            <p className="text-[12.5px] text-slate-500">This kind of change (SQL statements and server commands) cannot be undone from here.</p>
          )}
        </div>
      )}
      <ConfirmDialog ask={ask} onClose={() => setAsk(null)} />
    </li>
  );
}

function TrackerTab({ overview, reload }: { overview: ExternalMcpOverview; reload: () => Promise<void> }) {
  const [items, setItems] = useState<McpActivity[] | null>(null);
  const [changedOnly, setChangedOnly] = useState(true);
  const [connection, setConnection] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await externalMcpApi.activity({ changedOnly, connection, q: query, limit: 50 });
      setItems(r.items);
      setMore(r.items.length === 50);
    } catch (e) {
      setNote({ ok: false, text: messageOf(e) });
    }
  }, [changedOnly, connection, query]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    void load();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  const loadMore = async () => {
    if (!items?.length) return;
    setBusy(true);
    try {
      const r = await externalMcpApi.activity({ changedOnly, connection, q: query, before: items[items.length - 1].createdAt, limit: 50 });
      setItems([...items, ...r.items]);
      setMore(r.items.length === 50);
    } finally {
      setBusy(false);
    }
  };

  const sources = useMemo(() => [
    ...overview.connections.map((c) => ({ id: c.id, name: c.appName })),
    ...overview.keys.map((k) => ({ id: k.id, name: `${k.name} (key)` })),
  ], [overview]);

  const t = overview.totals;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Changes made", t.changes], ["All calls", t.calls], ["Last 24 hours", t.today], ["Failed calls", t.errors]].map(([label, value]) => (
          <div key={label} className={`${card} p-4`}>
            <p className="text-[13px] font-medium text-slate-600 dark:text-slate-400">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">{Number(value).toLocaleString()}</p>
          </div>
        ))}
      </div>

      <div className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-white/10">
          {[[true, "Changes only"], [false, "Everything"]].map(([v, label]) => (
            <button key={String(v)} type="button" onClick={() => setChangedOnly(v as boolean)}
              className={`rounded-md px-3 py-1.5 text-[13px] font-medium ${changedOnly === v ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-600 hover:text-slate-900 dark:text-slate-400"}`}>
              {label as string}
            </button>
          ))}
        </div>
        <select className={`${pick} h-9`} value={connection} onChange={(e) => setConnection(e.target.value)} aria-label="App">
          <option value="">All apps</option>
          {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <form className="relative min-w-[200px] flex-1" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input className={`${field} h-9 pl-9`} placeholder="Search tool, table, file or command, then Enter" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <Button type="button" variant="outline" size="lg" onClick={() => { void load(); void reload(); }}><RefreshCw /> Refresh</Button>
      </div>

      {note && (
        <p className={`flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] ${note.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200" : "bg-red-50 text-red-800 dark:bg-red-400/10 dark:text-red-200"}`}>
          {note.ok ? <Check className="size-4" /> : <AlertCircle className="size-4" />} {note.text}
        </p>
      )}

      <div className={card}>
        {items === null ? (
          <p className="flex items-center gap-2 p-6 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</p>
        ) : items.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">{changedOnly ? "No changes yet. Everything a connected app changes shows here, with Undo." : "No calls yet."}</p>
        ) : (
          <ul>
            {items.map((item) => (
              <ActivityItem key={item.id} item={item}
                onUndone={(text) => { setNote({ ok: true, text: `Undone: ${text}` }); void load(); void reload(); }}
                onError={(text) => setNote({ ok: false, text })} />
            ))}
          </ul>
        )}
      </div>
      {more && <div className="text-center"><Button type="button" variant="outline" size="lg" disabled={busy} onClick={loadMore}>{busy && <Loader2 className="animate-spin" />} Show older</Button></div>}
    </div>
  );
}

// ─── Connections ───

function ConnectionsTab({ overview, reload }: { overview: ExternalMcpOverview; reload: () => Promise<void> }) {
  const [ask, setAsk] = useState<Confirm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [access, setAccess] = useState<McpAccessLevel>("full");
  const [made, setMade] = useState<{ name: string; secret: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<unknown>) => async () => {
    setError(null);
    try { await work(); await reload(); } catch (e) { setError(messageOf(e)); }
  };
  const createKey = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await externalMcpApi.createKey(name.trim(), access);
      setMade({ name: r.key.name, secret: r.secret });
      setName("");
      await reload();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  const row = "flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-100 px-4 py-3 last:border-0 dark:border-white/5";
  return (
    <div className="space-y-6">
      {error && <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:bg-red-400/10 dark:text-red-200"><AlertCircle className="size-4" /> {error}</p>}

      <section className={card}>
        <div className="border-b border-slate-100 px-4 py-3 dark:border-white/5">
          <p className="font-semibold text-slate-950 dark:text-white">Signed-in apps</p>
          <p className="text-[13px] text-slate-500">Apps that connected with Connect → Allow. Change what each may do, or disconnect it at once.</p>
        </div>
        {overview.connections.length === 0 ? <p className="p-4 text-sm text-slate-500">No app has signed in yet. Use the Connect tab.</p> : overview.connections.map((c) => (
          <div key={c.id} className={row}>
            <Plug className="size-4 text-slate-400" />
            <div className="min-w-[180px] flex-1">
              <p className="font-medium text-slate-950 dark:text-white">{c.appName}</p>
              <p className="text-[12.5px] text-slate-500">Allowed by {c.userEmail ?? "—"} · {ago(c.createdAt)} · last used {ago(c.lastUsedAt).toLowerCase()}</p>
            </div>
            <select className={`${pick} h-9`} value={c.access} aria-label={`Access for ${c.appName}`}
              onChange={(e) => { const a = e.target.value as McpAccessLevel; if (a === "full") setAsk({ title: `Give ${c.appName} full system access?`, text: ACCESS_TEXT.full, action: "Give full access", danger: true, run: run(() => externalMcpApi.setAccess(c.id, a)) }); else void run(() => externalMcpApi.setAccess(c.id, a))(); }}>
              {(["read", "manage", "full"] as McpAccessLevel[]).map((a) => <option key={a} value={a}>{ACCESS_LABEL[a]}</option>)}
            </select>
            <Button type="button" variant="outline" size="lg" onClick={() => setAsk({ title: `Disconnect ${c.appName}?`, text: "It stops working right away. To use it again, connect it again from the app.", action: "Disconnect", danger: true, run: run(() => externalMcpApi.disconnect(c.id)) })}>
              <Unplug /> Disconnect
            </Button>
          </div>
        ))}
      </section>

      <section className={card}>
        <div className="border-b border-slate-100 px-4 py-3 dark:border-white/5">
          <p className="font-semibold text-slate-950 dark:text-white">Access key for other apps</p>
          <p className="text-[13px] text-slate-500">For apps that cannot sign in. The key is shown once; anyone with it gets the chosen access.</p>
        </div>
        <form onSubmit={createKey} className="flex flex-wrap items-end gap-3 p-4">
          <label className="min-w-[200px] flex-1"><span className="mb-1.5 block text-[13px] font-medium text-slate-700 dark:text-slate-300">Name</span>
            <input className={field} required maxLength={80} placeholder="For example: n8n server" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label><span className="mb-1.5 block text-[13px] font-medium text-slate-700 dark:text-slate-300">Access</span>
            <select className={pick} value={access} onChange={(e) => setAccess(e.target.value as McpAccessLevel)}>
              {(["read", "manage", "full"] as McpAccessLevel[]).map((a) => <option key={a} value={a}>{ACCESS_LABEL[a]}</option>)}
            </select>
          </label>
          <Button type="submit" size="lg" disabled={busy || !name.trim()}>{busy ? <Loader2 className="animate-spin" /> : <KeyRound />} Create key</Button>
        </form>
        {made && (
          <div className="mx-4 mb-4 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-400/20 dark:bg-amber-400/10">
            <p className="text-[13px] font-medium text-amber-900 dark:text-amber-100">Key “{made.name}”: copy it now, it is not shown again.</p>
            <CopyField value={made.secret} id="secret" label="Copy key" />
            <CopyField value={`${overview.serverUrl}?key=${made.secret}`} id="url" label="Copy address with key" />
          </div>
        )}
        {overview.keys.map((k) => (
          <div key={k.id} className={row}>
            <KeyRound className="size-4 text-slate-400" />
            <div className="min-w-[180px] flex-1">
              <p className="font-medium text-slate-950 dark:text-white">{k.name} <span className="font-mono text-[12px] text-slate-400">{k.prefix}…</span></p>
              <p className="text-[12.5px] text-slate-500">By {k.createdByEmail ?? "—"} · {ago(k.createdAt)} · last used {ago(k.lastUsedAt).toLowerCase()}</p>
            </div>
            <AccessBadge access={k.access} />
            <Button type="button" variant="outline" size="lg" onClick={() => setAsk({ title: `Revoke “${k.name}”?`, text: "Apps using this key stop working right away.", action: "Revoke", danger: true, run: run(() => externalMcpApi.revokeKey(k.id)) })}>
              <Trash2 /> Revoke
            </Button>
          </div>
        ))}
      </section>
      <ConfirmDialog ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

// ─── Page ───

type Tab = "connect" | "tracker" | "connections";

function ExternalMcp() {
  const { user } = useAuth();
  const [overview, setOverview] = useState<ExternalMcpOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);

  const reload = useCallback(async () => {
    try {
      const o = await externalMcpApi.overview();
      setOverview(o);
      // Nothing connected yet: start on Connect; otherwise on the tracker.
      setTab((current) => current ?? (o.connections.length + o.keys.length === 0 ? "connect" : "tracker"));
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    if (user?.role === "super") void reload();
  }, [user?.role, reload]);

  if (user && user.role !== "super") {
    return (
      <div className={`${card} mx-auto mt-10 max-w-md p-8 text-center`}>
        <ShieldAlert className="mx-auto size-8 text-slate-400" />
        <p className="mt-3 font-semibold text-slate-950 dark:text-white">Only the admin can open MCP for Clients Portal</p>
        <p className="mt-1 text-sm text-slate-500">Connected AI apps can change the whole system, so this page is for the admin.</p>
      </div>
    );
  }

  const tabs: Array<[Tab, string, LucideIcon]> = [["connect", "Connect", Plug], ["tracker", "Tracker", Server], ["connections", "Connections", KeyRound]];
  const connected = overview ? overview.connections.length + overview.keys.length : 0;
  return (
    <>
      <PageHeader />
      {error && <p className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:bg-red-400/10 dark:text-red-200"><AlertCircle className="size-4" /> {error}</p>}
      {!overview || !tab ? (
        !error && <p className="mt-8 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-white/10" role="tablist">
            {tabs.map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium ${tab === id ? "border-brand-700 text-slate-950 dark:border-brand-400 dark:text-white" : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"}`}>
                <Icon className="size-4" /> {label}
                {id === "connections" && connected > 0 && <span className="rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-600 dark:bg-white/10 dark:text-slate-300">{connected}</span>}
              </button>
            ))}
          </div>
          <div className="mt-6">
            {tab === "connect" && <ConnectTab url={overview.serverUrl} />}
            {tab === "tracker" && <TrackerTab overview={overview} reload={reload} />}
            {tab === "connections" && <ConnectionsTab overview={overview} reload={reload} />}
          </div>
        </>
      )}
    </>
  );
}

export default function ExternalMcpPage() {
  return (
    <RequireAuth>
      <DashboardLayout>
        <ExternalMcp />
      </DashboardLayout>
    </RequireAuth>
  );
}

