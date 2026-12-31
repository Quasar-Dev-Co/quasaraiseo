"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mail, type LucideIcon } from "lucide-react";

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle,
} from "@/components/ui/shadcn-alert-dialog";

// Shared by Client links and its Greetings page.

export const field =
  "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-400/20 disabled:opacity-60 dark:border-white/10 dark:bg-slate-800 dark:text-white";
export const label = "mb-1.5 block text-[13px] font-medium text-slate-700 dark:text-slate-300";
export const card = "rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/50";

export const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

// What a button asks before it acts.
export type Ask = { icon: LucideIcon; title: string; text: string; action: string; danger?: boolean; run: () => Promise<unknown> };

export function AskDialog({ ask, close, act }: { ask: Ask | null; close: () => void; act: (action: () => Promise<unknown>) => void }) {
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

const PAGES = [
  { href: "/client-links", label: "Clients and links" },
  { href: "/client-links/greetings", label: "Greetings" },
];

export function ClientLinksNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Client links" className="mb-5 inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-slate-900/50">
      {PAGES.map((p) => {
        const on = pathname === p.href;
        return (
          <Link key={p.href} href={p.href} scroll={false} aria-current={on ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${on ? "bg-brand-50 text-brand-800 dark:bg-brand-400/15 dark:text-brand-200" : "text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"}`}>
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
