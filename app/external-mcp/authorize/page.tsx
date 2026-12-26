"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, AlertTriangle, Check, Loader2, Plug, ShieldAlert } from "lucide-react";

import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { ACCESS_LABEL, ACCESS_TEXT, externalMcpApi, type McpAccessLevel, type SignInRequest } from "@/lib/external-mcp-api";

// The Allow screen. An outside AI app that connects to Quasar's MCP server sends the
// admin here (through the backend's /oauth/authorize). The admin chooses what the
// app may do and allows or refuses it; the browser then goes back to the app.

const LEVELS: McpAccessLevel[] = ["full", "manage", "read"];

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-slate-900 sm:p-8">{children}</div>
    </main>
  );
}

function Allow() {
  const id = useSearchParams().get("request") ?? "";
  const { user } = useAuth();
  const [req, setReq] = useState<SignInRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<McpAccessLevel>("full");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"allowed" | "denied" | null>(null);

  useEffect(() => {
    if (!id || user?.role !== "super") return;
    externalMcpApi.signInRequest(id).then(setReq, (e: Error) => setError(e.message));
  }, [id, user?.role]);

  if (user && user.role !== "super") {
    return (
      <Shell>
        <ShieldAlert className="size-8 text-slate-400" />
        <h1 className="mt-3 text-lg font-semibold text-slate-950 dark:text-white">Only the admin can connect apps</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">You are signed in as {user.email}. Ask the admin to connect this app.</p>
      </Shell>
    );
  }

  const answer = async (allow: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const { redirect } = allow ? await externalMcpApi.allow(id, access) : await externalMcpApi.deny(id);
      setDone(allow ? "allowed" : "denied");
      window.location.href = redirect;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Shell>
        <span className="flex size-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300"><Check className="size-5" /></span>
        <h1 className="mt-3 text-lg font-semibold text-slate-950 dark:text-white">{done === "allowed" ? `${req?.appName} is connected` : "The app was not allowed"}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">You can go back to {req?.appName ?? "the app"}. {done === "allowed" && "Everything it does shows in MCP for Clients Portal → Tracker."}</p>
        <Button className="mt-5" size="lg" variant="outline" render={<Link href="/external-mcp" />} nativeButton={false}>Open MCP for Clients Portal</Button>
      </Shell>
    );
  }

  if (error || !id) {
    return (
      <Shell>
        <AlertCircle className="size-8 text-red-500" />
        <h1 className="mt-3 text-lg font-semibold text-slate-950 dark:text-white">This app could not connect</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{error ?? "The address is missing the sign-in request. Start connecting again in the app."}</p>
      </Shell>
    );
  }

  if (!req) return <Shell><p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</p></Shell>;

  const ended = req.expired || req.status !== "pending";
  return (
    <Shell>
      <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-400/10 dark:text-brand-300"><Plug className="size-5" /></span>
      <h1 className="mt-4 text-xl font-semibold text-slate-950 dark:text-white">{req.appName} wants to connect to Quasar</h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        Signed in as {user?.email}. After you allow it, the app goes back to <b className="font-medium text-slate-800 dark:text-slate-200">{req.returnsTo}</b>.
      </p>
      {ended ? (
        <p className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">This sign-in request has ended. Start connecting again in {req.appName}.</p>
      ) : (
        <>
          <fieldset className="mt-5 space-y-2">
            <legend className="mb-2 text-[13px] font-semibold text-slate-800 dark:text-slate-200">What may it do?</legend>
            {LEVELS.map((a) => (
              <label key={a} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${access === a ? "border-brand-500 bg-brand-50/60 dark:border-brand-400 dark:bg-brand-400/10" : "border-slate-200 dark:border-white/10"}`}>
                <input type="radio" name="access" className="mt-1 accent-brand-700" checked={access === a} onChange={() => setAccess(a)} />
                <span>
                  <span className="block text-sm font-medium text-slate-950 dark:text-white">{ACCESS_LABEL[a]}</span>
                  <span className="block text-[13px] text-slate-600 dark:text-slate-400">{ACCESS_TEXT[a]}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {access === "full" && (
            <p className="mt-3 flex gap-2 rounded-lg bg-red-50 p-3 text-[13px] text-red-800 dark:bg-red-400/10 dark:text-red-200">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              The app can read and change every table, file and run commands on the server. Every call is recorded in the Tracker, and database and file changes can be undone there. You can lower the access or disconnect it at any time.
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => answer(false)}>Don’t allow</Button>
            <Button type="button" size="lg" variant={access === "full" ? "destructive" : "default"} disabled={busy} onClick={() => answer(true)}>
              {busy && <Loader2 className="animate-spin" />} Allow {ACCESS_LABEL[access].toLowerCase()}
            </Button>
          </div>
        </>
      )}
    </Shell>
  );
}

export default function AuthorizePage() {
  return (
    <RequireAuth>
      <Suspense fallback={<Shell><p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading…</p></Shell>}>
        <Allow />
      </Suspense>
    </RequireAuth>
  );
}
