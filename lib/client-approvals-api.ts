const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

// Client approvals: improvements, monthly reports, AI answer checks and speed tests that an AI app added through
// MCP. The client portal shows them only after someone approved them here, or at once when the admin turned on
// Auto approve.
// Backend: src/modules/portal/portal.approvals.ts (/api/client-approvals, everyone signed in).

function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("quasar_auth_token") : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(path = "", body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE_URL}/api/client-approvals${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { message?: string }).message || `Request failed (${res.status})`);
  return data as T;
}

export type Text = { nl: string; en?: string } | null;

export interface Fix {
  category: "indexing" | "content" | "links" | "geo" | "speed";
  status: "open" | "progress" | "fixed";
  title: Text;
  was: Text;
  now: Text;
  impact: Text;
  foundOn: string;
  fixedOn: string | null;
}

interface Item {
  id: string;
  siteId: string;
  siteName: string;
  siteUrl: string;
  createdAt: string;
  approvedAt: string | null;
  approvedBy: string | null;
}

export interface FixItem extends Item {
  /** A new draft. Otherwise the client sees `fix` now, and `pending` is the change that waits. */
  isNew?: boolean;
  fix: Fix;
  pending: Partial<Fix> | null;
  /** Sent back when approving, so a text that changed meanwhile is not approved unread. */
  version: string;
}

type Channel = ["yes" | "no" | "source" | "top", Text] | null;

/** The figures under Results → AI answers in the client portal. A report of the team can have fewer. */
export interface AiFigures {
  now?: number;
  prev?: number | null;
  chatgpt?: [number, number] | null;
  weekly?: Array<{ start: string; value: number | null }> | null;
  pages?: Array<{ title: string; url?: string | null; now: number; prev?: number | null }> | null;
  checks?: Array<{ question: string; aio: Channel; gpt: Channel; google: Channel }> | null;
}

/** Monthly goals: AI answers, seen in Google, visitors from Google. */
export type Goals = Partial<Record<"ai" | "impr" | "clicks", number>>;

export interface Report {
  reportDate: string;
  title: Text;
  note: Text;
  ai: AiFigures | null;
  /** New goals that wait together with the report. */
  goals?: Goals | null;
}

export interface ReportItem extends Item {
  isNew?: boolean;
  report: Report;
  pending: Partial<Omit<Report, "reportDate">> | null;
  goalsNow?: Goals;
  version: string;
}

export interface GeoItem extends Item {
  query: string;
  platform: "chatgpt" | "google_ai" | "perplexity" | "gemini" | "other";
  mentioned: boolean;
  position: number | null;
  citedUrl: string | null;
  answerExcerpt: string | null;
  checkedAt: string;
}

/** One test of the homepage on a mobile phone by Google PageSpeed. */
export interface SpeedItem extends Item {
  score: number;
  lcpMs: number;
  tbtMs: number;
  cls: number;
  checkedAt: string;
}

export interface Choice { fixes: FixItem[]; reports: ReportItem[]; geo: GeoItem[]; speed: SpeedItem[] }

/** On: what an AI app adds is visible to clients at once. Only a super user can change it. */
export interface AutoApprove { on: boolean; by: string | null; at: string | null }

/** Shown as `approvedBy` when no person approved the item. */
export const AUTO_APPROVED = "Auto approve";

export interface Approvals extends Choice {
  autoApprove?: AutoApprove;
  waiting: number;
  approved: Choice;
}

type Answer = { done: number; skipped: number };
const read = (list: Array<{ id: string; version: string }>) => list.map(({ id, version }) => ({ id, version }));
const versions = (c: Choice) => ({ fixes: read(c.fixes), reports: read(c.reports), geo: c.geo.map((g) => g.id), speed: c.speed.map((s) => s.id) });

export const clientApprovalsApi = {
  list: () => request<Approvals>(),
  setAuto: (on: boolean) => request<{ autoApprove: AutoApprove }>("/auto", { on }),
  approve: (c: Choice) => request<Answer>("/approve", versions(c)),
  reject: (c: Choice) => request<Answer>("/reject", versions(c)),
  hide: (c: Choice) => request<Answer>("/hide", { fixes: c.fixes.map((f) => f.id), reports: c.reports.map((r) => r.id), geo: c.geo.map((g) => g.id), speed: c.speed.map((s) => s.id) }),
};
